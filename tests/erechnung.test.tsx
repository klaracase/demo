import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, parseRoute } from '../src/App.tsx';
import {
  createDemoAnalytics,
  type AnalyticsStorage,
} from '../src/lib/analytics.ts';
import {
  createDocumentLibrary,
  createMemoryPageBlobStore,
} from '../src/lib/doc-library.ts';
import { assemblePageText, type PdfInspector } from '../src/lib/erechnung-pdf.ts';
import {
  createWasmErechnungRuntime,
  isLikelyXmlBytes,
  isPdfBytes,
  isWasmErrorEnvelope,
  type ErechnungReport,
  type ErechnungRuntime,
  type WasmErrorEnvelope,
  type WasmValidationResponse,
} from '../src/lib/erechnung-runtime.ts';
import {
  extractDominantCurrency,
  extractVisualAmountsCents,
  extractVisualDates,
  extractVisualIbans,
  extractVisualPdfFacts,
  extractVisualUstIds,
} from '../src/lib/erechnung-visual.ts';
import { getCopy } from '../src/lib/i18n.ts';
import type { OcrRuntime } from '../src/lib/ocr-runtime.ts';
import type { BundleStorageStatus, ModelStore } from '../src/lib/opfs-store.ts';

function makeStubStore(): ModelStore {
  return {
    backend: 'opfs',
    async getStatus(): Promise<BundleStorageStatus> {
      return {
        backend: 'opfs',
        totalBytes: 100,
        storedBytes: 0,
        ready: false,
        partial: false,
        perFileBytes: {},
        perFileVerified: {},
      };
    },
    async getFileSize() {
      return 0;
    },
    async openWriter() {
      throw new Error('not used');
    },
    async verifyFile() {
      return true;
    },
    async openModelBlobs() {
      return [];
    },
    async deleteFile() {
      return;
    },
    async deleteAll() {
      return;
    },
  };
}

function makeStubOcrRuntime(): OcrRuntime {
  return {
    isLoaded: () => false,
    isMultithread: () => true,
    getRuntimeKind: () => 'wasm-mt',
    ensureLoaded: vi.fn(async () => undefined),
    extractPage: vi.fn(async () => ({ rawText: '{}', latencyMs: 100 })),
    unload: vi.fn(async () => undefined),
  };
}

function makeTestLibrary() {
  return createDocumentLibrary({
    useIndexedDb: false,
    blobStore: createMemoryPageBlobStore(),
  });
}

function makeTestAnalytics() {
  const map = new Map<string, string>();
  const storage: AnalyticsStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const beacons: string[] = [];
  const sendBeacon = vi.fn((_url: string, data?: BodyInit | null) => {
    if (data instanceof Blob) {
      void data.text().then((t) => beacons.push(t));
    } else if (typeof data === 'string') {
      beacons.push(data);
    }
    return true;
  });
  const analytics = createDemoAnalytics({
    storage,
    hasBrowserSignal: () => false,
    sendBeacon,
  });
  return { analytics, sendBeacon, beacons };
}

const FAKE_IBAN_REPORT: ErechnungReport = {
  ok: true,
  ampel: 'amber',
  invoice: {
    doc_type: 'rechnung',
    invoice_number: 'RE-2026-4812',
    issue_date: '17.12.2026',
    due_date: '31.12.2026',
    service_period: '01.12.2026 - 17.12.2026',
    buyer_reference: '04011000-12345-67',
    currency: 'EUR',
    vendor_name: 'Mustermann Werkzeuge GmbH',
    vendor_address: 'Musterstraße 12, 40213 Düsseldorf',
    vendor_ust_id: 'DE123456789',
    vendor_steuernummer: null,
    vendor_iban: 'DE44500105175407324931',
    vendor_bic: 'COBADEFFXXX',
    customer_name: 'Beispielbau Nord GmbH',
    customer_address: 'Hafenstraße 44, 20457 Hamburg',
    reverse_charge: false,
    is_credit_note: false,
    type_code: '380',
    line_items: [
      {
        position: 1,
        description: 'Industrie-Drehmomentschlüssel Satz 1/2"',
        quantity: 4,
        unit: 'C62',
        unit_price_cents: 62000,
        vat_rate_pct: 19,
        net_cents: 248000,
      },
    ],
    vat_breakdown: [
      {
        rate_pct: 19,
        category_code: 'S',
        net_cents: 405042,
        vat_cents: 76958,
        gross_cents: 482000,
      },
    ],
    total_net_cents: 405042,
    total_vat_cents: 76958,
    total_gross_cents: 482000,
    erechnung_format: 'zugferd_cii',
    erechnung_profile: 'EN16931',
    _source: 'erechnung_xml',
  },
  errors: [],
  warnings: [],
  info: [],
  visual_warnings: [
    'E-Rechnung Sichtprüfung: XML-IBAN weicht von sichtbarer PDF-IBAN ab - Zahlungsempfänger prüfen!',
  ],
  tamper_flags: ['VISUAL_IBAN_MISMATCH'],
  attachment_name: 'factur-x.xml',
  visual_crosscheck_performed: true,
};

const VALID_ZUGFERD_REPORT: ErechnungReport = {
  ...FAKE_IBAN_REPORT,
  ok: true,
  ampel: 'green',
  invoice: {
    ...FAKE_IBAN_REPORT.invoice,
    vendor_iban: 'DE89370400440532013000',
  },
  visual_warnings: [],
  tamper_flags: [],
};

const VALID_XRECHNUNG_REPORT: ErechnungReport = {
  ...VALID_ZUGFERD_REPORT,
  invoice: {
    ...VALID_ZUGFERD_REPORT.invoice,
    erechnung_format: 'xrechnung_ubl_invoice',
    erechnung_profile: 'XRECHNUNG',
  },
  attachment_name: null,
  visual_crosscheck_performed: false,
};

const NO_XML_ENVELOPE: WasmErrorEnvelope = {
  ok: false,
  ampel: 'red',
  error: {
    error_code: 'NoEmbeddedXmlFound',
  },
};

function makeStubErechnungRuntime(handlers?: {
  onPdf?: (bytes: Uint8Array, visualText?: string | null) => WasmValidationResponse;
  onXml?: (bytes: Uint8Array) => WasmValidationResponse;
}): ErechnungRuntime {
  return {
    isReady: () => true,
    ensureReady: vi.fn(async () => undefined),
    validateHybridPdf: vi.fn(async (bytes, visualText) => {
      const response = handlers?.onPdf
        ? handlers.onPdf(bytes, visualText)
        : VALID_ZUGFERD_REPORT;
      return {
        response,
        rawJson: JSON.stringify(response),
        elapsedMs: 1.4,
      };
    }),
    validateXml: vi.fn(async (bytes) => {
      const response = handlers?.onXml
        ? handlers.onXml(bytes)
        : VALID_XRECHNUNG_REPORT;
      return {
        response,
        rawJson: JSON.stringify(response),
        elapsedMs: 0.9,
      };
    }),
    checkIbanMod97: vi.fn(async () => true),
  };
}

function makeStubPdfInspector(visualText: string): PdfInspector {
  return vi.fn(async () => ({
    visualText,
    pageCount: 1,
    previewCanvas: null,
    previewWidth: 0,
    previewHeight: 0,
  }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('E-Rechnung route parsing, visual extractor, and runtime helpers', () => {
  it('parses /erechnung, /en/erechnung, and /zugferd aliases to canonical paths', () => {
    expect(parseRoute('/erechnung')).toEqual({
      locale: 'de',
      view: 'erechnung',
      canonicalPath: '/erechnung',
      isAlias: false,
    });
    expect(parseRoute('/en/erechnung')).toEqual({
      locale: 'en',
      view: 'erechnung',
      canonicalPath: '/en/erechnung',
      isAlias: false,
    });
    expect(parseRoute('/zugferd')).toEqual({
      locale: 'de',
      view: 'erechnung',
      canonicalPath: '/erechnung',
      isAlias: true,
    });
    expect(parseRoute('/en/zugferd/')).toEqual({
      locale: 'en',
      view: 'erechnung',
      canonicalPath: '/en/erechnung',
      isAlias: true,
    });
  });

  it('detects PDF vs XML bytes and extracts visible IBANs, amounts, and currencies', () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n...');
    const xmlBytes = new TextEncoder().encode('<?xml version="1.0"?><Invoice/>');
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);

    expect(isPdfBytes(pdfBytes)).toBe(true);
    expect(isPdfBytes(xmlBytes)).toBe(false);
    expect(isLikelyXmlBytes(xmlBytes)).toBe(true);
    expect(isLikelyXmlBytes(pngBytes, 'photo.png')).toBe(false);
    expect(isWasmErrorEnvelope(NO_XML_ENVELOPE)).toBe(true);
    expect(isWasmErrorEnvelope(VALID_ZUGFERD_REPORT)).toBe(false);

    const sampleVisualText = [
      'Mustermann Werkzeuge GmbH',
      'USt-IdNr.: DE 123 456 789',
      'Rechnungsnummer: RE-2026-4812',
      'Datum: 17.12.2026',
      'Nettobetrag: 4.050,42 €',
      'Umsatzsteuer (19%): 769,58 €',
      'Gesamtbetrag Brutto: 4.820,00 €',
      'Bitte überweisen Sie an IBAN: DE89 3704 0044 0532 0130 00',
      'SEPA-Mandat Lastschrift von Ihrem Konto: DE44 5001 0517 5407 3249 31',
    ].join('\n');

    // Debit line IBAN is skipped, vendor IBAN is preserved
    expect(extractVisualIbans(sampleVisualText)).toEqual(['DE89370400440532013000']);
    expect(extractVisualAmountsCents(sampleVisualText)).toContain(482000);
    expect(extractVisualAmountsCents(sampleVisualText)).toContain(405042);
    expect(extractVisualAmountsCents(sampleVisualText)).toContain(76958);
    expect(extractDominantCurrency(sampleVisualText)).toBe('EUR');
    expect(extractVisualDates(sampleVisualText).map((d) => d.display)).toContain('17.12.2026');
    expect(extractVisualUstIds(sampleVisualText)).toContain('DE123456789');

    const facts = extractVisualPdfFacts(sampleVisualText, {
      total_gross_cents: 482000,
      total_net_cents: 405042,
      total_vat_cents: 76958,
      invoice_number: 'RE-2026-4812',
      issue_date: '17.12.2026',
      vendor_ust_id: 'DE123456789',
    });
    expect(facts.matchedGrossCents).toBe(482000);
    expect(facts.matchedNetCents).toBe(405042);
    expect(facts.matchedVatCents).toBe(76958);
    expect(facts.invoiceNumberFound).toBe(true);
    expect(facts.matchedIssueDate).toBe('17.12.2026');
    expect(facts.matchedUstId).toBe('DE123456789');
    expect(facts.ibans).toEqual(['DE89370400440532013000']);
  });

  it('uses precision XML-vs-PDF consistency wording (no blanket anti-fraud claims) and BMF citations in DE + EN', () => {
    for (const locale of ['de', 'en'] as const) {
      const copy = getCopy(locale);
      const serialized = JSON.stringify(copy.erechnung);
      expect(serialized.toLowerCase()).not.toContain('anti-fraud');
      expect(copy.erechnung.bmfCitation).toContain('BMF 15.10.2024');
      expect(copy.erechnung.scopeRulesNote).toContain('KoSIT');
      expect(copy.erechnung.scopeConstructionNote).toContain('BMF 15.10.2026');
    }
  });

  it('assembles PDF.js text items preserving line breaks and avoiding split-token spaces', () => {
    const assembled = assemblePageText([
      { str: 'Brutto:', width: 32, transform: [10, 0, 0, 10, 40, 700] },
      { str: '4.', width: 8, transform: [10, 0, 0, 10, 80, 700] },
      { str: '820,00', width: 30, transform: [10, 0, 0, 10, 88.5, 700], hasEOL: true },
      { str: 'IBAN DE89 3704 0044 0532 0130 00', width: 140, transform: [10, 0, 0, 10, 40, 680] },
    ]);
    expect(assembled).toBe('Brutto: 4.820,00\nIBAN DE89 3704 0044 0532 0130 00');
  });

  it('initializes WASM bindings lazily via createWasmErechnungRuntime', async () => {
    const initMock = vi.fn(async () => undefined);
    const validateXmlMock = vi.fn(() => JSON.stringify(VALID_XRECHNUNG_REPORT));
    const validatePdfMock = vi.fn(() => JSON.stringify(FAKE_IBAN_REPORT));
    const checkIbanMock = vi.fn(() => true);

    const runtime = createWasmErechnungRuntime({
      jsUrl: '/test-wasm.js',
      wasmUrl: '/test-wasm.wasm',
      importBindings: async () => ({
        default: initMock,
        validate_xml_json: validateXmlMock,
        validate_hybrid_pdf_json: validatePdfMock,
        check_iban_mod97: checkIbanMock,
      }),
    });

    expect(runtime.isReady()).toBe(false);
    const xmlRes = await runtime.validateXml(new Uint8Array([0x3c, 0x3e]));
    expect(runtime.isReady()).toBe(true);
    expect(initMock).toHaveBeenCalledWith({ module_or_path: '/test-wasm.wasm' });
    expect(xmlRes.response.ampel).toBe('green');

    const pdfRes = await runtime.validateHybridPdf(new Uint8Array([0x25, 0x50, 0x44, 0x46]), '   ');
    expect(validatePdfMock).toHaveBeenCalledWith(expect.any(Uint8Array), null);
    expect(pdfRes.response.ampel).toBe('amber');
    expect(await runtime.checkIbanMod97('DE89370400440532013000')).toBe(true);
  });
});

describe('Multi-Demo Hub & Navigation (/ , /en , /erechnung , /en/erechnung , /zugferd)', () => {
  it('renders BOTH live featured cards on / and /en and switches nav routes cleanly', () => {
    const { analytics } = makeTestAnalytics();
    render(
      <App
        initialPath="/"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={makeStubErechnungRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    const grid = screen.getByTestId('hub-featured-grid');
    expect(within(grid).getByTestId('hub-card-erechnung')).toHaveTextContent(
      'E-Rechnung & ZUGFeRD-Prüfer',
    );
    expect(within(grid).getByTestId('hub-card-ocr')).toHaveTextContent(
      'klaracase Beleg OCR 0.8B',
    );

    // Header has Demos, Beleg OCR, and E-Rechnung links
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const erechnungNav = within(nav).getByRole('link', { name: 'E-Rechnung' });
    expect(erechnungNav).toHaveAttribute('href', '/erechnung');

    // Navigate to /erechnung via header nav
    fireEvent.click(erechnungNav);
    expect(screen.getByTestId('erechnung-page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'EN' })).toHaveAttribute(
      'href',
      '/en/erechnung',
    );

    // Switch to English preserving /en/erechnung
    fireEvent.click(screen.getByRole('link', { name: 'EN' }));
    expect(
      screen.getByRole('heading', { name: 'E-Rechnung & XML-vs-PDF Checker' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'DE' })).toHaveAttribute(
      'href',
      '/erechnung',
    );
  });

  it('routes /zugferd and /en/zugferd directly to the E-Rechnung checker', () => {
    const { unmount } = render(
      <App
        initialPath="/zugferd"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={makeStubErechnungRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'E-Rechnung & XML-vs-PDF Prüfer' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('footer-good-to-know')).not.toBeInTheDocument();
    unmount();

    render(
      <App
        initialPath="/en/zugferd"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={makeStubErechnungRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'E-Rechnung & XML-vs-PDF Checker' }),
    ).toBeInTheDocument();
  });
});

describe('E-Rechnung Checker UI flows (Fake-IBAN fraud alert, green verified, NoEmbeddedXmlFound -> /ocr)', () => {
  it('renders dramatic Fake-IBAN fraud alert, side-by-side PDF vs XML IBAN diff, VAT/items, and raw JSON copy', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const pdfBytes = new TextEncoder().encode('%PDF-1.7 fake tampered sample');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/samples/fake-iban-tampered-zugferd.pdf') {
        return new Response(pdfBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }
      return new Response('{}', { status: 200 });
    });

    const runtime = makeStubErechnungRuntime({
      onPdf: () => FAKE_IBAN_REPORT,
    });
    const inspector = makeStubPdfInspector(
      [
        'Mustermann Werkzeuge GmbH',
        'USt-IdNr.: DE123456789',
        'Rechnungsnummer: RE-2026-4812',
        'Rechnungsdatum: 17.12.2026',
        'Netto: 4.050,42 €',
        'MwSt.: 769,58 €',
        'Brutto: 4.820,00 €',
        'IBAN: DE89 3704 0044 0532 0130 00',
      ].join('\n'),
    );
    const { analytics, sendBeacon } = makeTestAnalytics();

    render(
      <App
        initialPath="/erechnung"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={runtime}
        injectedPdfInspector={inspector}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    expect(screen.getByTestId('erechnung-privacy-badge')).toHaveTextContent(
      '~900 KB WASM · <2 ms · 0 Bytes Upload · Flugmodus-fähig',
    );
    expect(screen.getByTestId('erechnung-bmf-citation')).toHaveTextContent(
      'BMF 15.10.2024, Rn. 31–32',
    );
    expect(screen.getByTestId('erechnung-scope-card')).toHaveTextContent(
      'BMF 15.10.2026, Rn. 4 & 14',
    );

    // Downloadable ERP test file button in sample bar
    const barDownload = screen.getByTestId('download-erp-sample-bar');
    expect(barDownload).toHaveAttribute(
      'href',
      '/samples/fake-iban-tampered-zugferd.pdf',
    );
    expect(barDownload).toHaveAttribute(
      'download',
      'klaracase-fake-iban-test-invoice.pdf',
    );
    const callsBeforeDownload = sendBeacon.mock.calls.length;
    fireEvent.click(barDownload);
    expect(sendBeacon.mock.calls.length).toBe(callsBeforeDownload + 1);

    expect(screen.getByTestId('erechnung-dropzone')).toBeInTheDocument();

    // Click 1-click Fake-IBAN sample button
    fireEvent.click(screen.getByTestId('sample-fake-iban'));

    await waitFor(() => {
      expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
        'data-verdict',
        'fraud',
      );
    });

    const verdict = screen.getByTestId('erechnung-verdict');
    expect(verdict).toHaveTextContent('ALARM: XML-vs-PDF Abweichung erkannt');
    expect(verdict).toHaveTextContent(
      'EN 16931 XML ist formal gültig: Standard-Validatoren zeigen GRÜN. Das ERP überweist jedoch an die abweichende XML-IBAN!',
    );
    expect(screen.getByTestId('erechnung-tamper-flags')).toHaveTextContent(
      'VISUAL_IBAN_MISMATCH',
    );
    expect(screen.getByTestId('erechnung-timing-badge')).toHaveTextContent(
      '1,4 ms · 0 Bytes Upload',
    );

    // Downloadable ERP test file CTA also appears inside the mismatch alert banner
    const alertDownload = within(verdict).getByTestId('download-erp-sample-alert');
    expect(alertDownload).toHaveAttribute(
      'href',
      '/samples/fake-iban-tampered-zugferd.pdf',
    );
    expect(alertDownload).toHaveAttribute(
      'download',
      'klaracase-fake-iban-test-invoice.pdf',
    );

    // Expanded consistency matrix shows all 8 fields with IBAN mismatch & matching others
    const diffCard = screen.getByTestId('erechnung-diff-card');
    expect(within(diffCard).getByTestId('diff-row-iban')).toHaveAttribute(
      'data-status',
      'mismatch',
    );
    expect(within(diffCard).getByTestId('diff-pdf-iban')).toHaveTextContent(
      'DE89 3704 0044 0532 0130 00',
    );
    expect(within(diffCard).getByTestId('diff-xml-iban')).toHaveTextContent(
      'DE44 5001 0517 5407 3249 31',
    );
    expect(within(diffCard).getByTestId('diff-row-iban')).toHaveTextContent(
      'ABWEICHUNG',
    );
    for (const matchKey of [
      'gross',
      'net',
      'vat',
      'currency',
      'invoice_number',
      'issue_date',
      'ust_id',
    ]) {
      expect(within(diffCard).getByTestId(`diff-row-${matchKey}`)).toHaveAttribute(
        'data-status',
        'match',
      );
    }

    // Breakdown shows formatted EUR amounts, VAT breakdown & line item
    const breakdown = screen.getByTestId('erechnung-breakdown');
    expect(breakdown).toHaveTextContent(/4\.820,00\s*€/);
    expect(breakdown).toHaveTextContent('Mustermann Werkzeuge GmbH');
    expect(breakdown).toHaveTextContent('RE-2026-4812');
    expect(breakdown).toHaveTextContent('Industrie-Drehmomentschlüssel Satz 1/2"');

    // Expand raw JSON viewer and copy JSON
    const jsonCard = screen.getByTestId('erechnung-json-viewer');
    fireEvent.click(
      within(jsonCard).getByRole('button', { name: 'Rohdaten (JSON) anzeigen' }),
    );
    expect(within(jsonCard).getByText(/VISUAL_IBAN_MISMATCH/)).toBeInTheDocument();

    fireEvent.click(within(jsonCard).getByRole('button', { name: 'JSON kopieren' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(within(jsonCard).getByText('Kopiert')).toBeInTheDocument();
    });

    // Dual-License & Ecosystem Footer Card displays MIT + AGPLv3 + Commercial OEM links
    const licenseCard = screen.getByTestId('erechnung-license-card');
    expect(licenseCard).toHaveTextContent('Browser-UI (MIT)');
    expect(licenseCard).toHaveTextContent('klaracase-erechnung (AGPLv3)');
    expect(
      within(licenseCard).getByRole('link', {
        name: /github\.com\/klaracase\/klaracase-erechnung/,
      }),
    ).toHaveAttribute('href', 'https://github.com/klaracase/klaracase-erechnung');
  });

  it('renders crisp GREEN verified verdict for valid ZUGFeRD PDF and XRechnung UBL 2.1 XML', async () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7 clean zugferd');
    const xmlBytes = new TextEncoder().encode('<?xml version="1.0"?><ubl:Invoice/>');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/samples/valid-zugferd-invoice.pdf') {
        return new Response(pdfBytes, { status: 200 });
      }
      if (url === '/samples/xrechnung-ubl.xml') {
        return new Response(xmlBytes, { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });

    const runtime = makeStubErechnungRuntime({
      onPdf: () => VALID_ZUGFERD_REPORT,
      onXml: () => VALID_XRECHNUNG_REPORT,
    });
    const inspector = makeStubPdfInspector(
      'Mustermann Werkzeuge GmbH\nBrutto: 4.820,00 €\nIBAN: DE89 3704 0044 0532 0130 00',
    );

    render(
      <App
        initialPath="/erechnung"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={runtime}
        injectedPdfInspector={inspector}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    fireEvent.click(screen.getByTestId('sample-valid-zugferd'));
    await waitFor(() => {
      expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
        'data-verdict',
        'green',
      );
    });
    expect(screen.getByTestId('erechnung-verdict')).toHaveTextContent(
      'VERIFIZIERT (GRÜN)',
    );
    expect(screen.getByTestId('diff-row-iban')).toHaveTextContent('STIMMT ÜBEREIN');

    // Switch to standalone XRechnung XML sample
    fireEvent.click(screen.getByTestId('sample-xrechnung'));
    await waitFor(() => {
      expect(screen.queryByTestId('erechnung-diff-card')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
      'data-verdict',
      'green',
    );
    expect(screen.getByTestId('erechnung-breakdown')).toHaveTextContent(
      'XRechnung UBL 2.1 · XRECHNUNG',
    );
  });

  it('shows contextual /ocr handoff CTA on NoEmbeddedXmlFound and navigates straight to /ocr', async () => {
    const runtime = makeStubErechnungRuntime({
      onPdf: () => NO_XML_ENVELOPE,
    });
    const inspector = makeStubPdfInspector('Plain scanned PDF without XML');

    render(
      <App
        initialPath="/erechnung"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={runtime}
        injectedPdfInspector={inspector}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    const fileInput = screen.getByTestId('erechnung-file-input');
    const plainPdf = new File([new TextEncoder().encode('%PDF-1.7 plain scan')], 'scan.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [plainPdf] } });

    await waitFor(() => {
      expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
        'data-verdict',
        'red',
      );
    });

    const handoff = screen.getByTestId('erechnung-ocr-handoff');
    const ctaLink = within(handoff).getByRole('link', {
      name: /Keine ZUGFeRD-XML eingebettet: lokal mit klaracase\/beleg-ocr-0\.8b auslesen/,
    });
    expect(ctaLink).toHaveAttribute('href', '/ocr');

    fireEvent.click(ctaLink);
    await waitFor(() => {
      expect(screen.getByTestId('onboarding-view')).toBeInTheDocument();
    });
  });

  it('renders calm neutral info notices while preserving GREEN verdict and highlights extended XML-vs-PDF mismatches', async () => {
    const greenWithInfoReport: ErechnungReport = {
      ...VALID_XRECHNUNG_REPORT,
      ok: true,
      ampel: 'green',
      info: [
        'XRechnung BR-DE-15: Leitweg-ID / BuyerReference (BT-10) fehlt (im B2B-Verkehr nach BMF 15.10.2025 Rn. 35a entbehrlich)',
      ],
    };

    const multiMismatchPdfReport: ErechnungReport = {
      ...VALID_ZUGFERD_REPORT,
      ok: true,
      ampel: 'amber',
      tamper_flags: [
        'VISUAL_VAT_MISMATCH',
        'VISUAL_NET_MISMATCH',
        'VISUAL_INVOICE_NUMBER_MISMATCH',
        'VISUAL_DATE_MISMATCH',
        'VISUAL_UST_ID_MISMATCH',
      ],
      visual_warnings: ['Mehrere XML-vs-PDF Abweichungen erkannt'],
    };

    const runtime = makeStubErechnungRuntime({
      onXml: () => greenWithInfoReport,
      onPdf: () => multiMismatchPdfReport,
    });
    const inspector = makeStubPdfInspector(
      'Mustermann Werkzeuge GmbH\nBrutto: 4.820,00 €\nIBAN: DE89 3704 0044 0532 0130 00',
    );

    render(
      <App
        initialPath="/erechnung"
        injectedStore={makeStubStore()}
        injectedRuntime={makeStubOcrRuntime()}
        injectedErechnungRuntime={runtime}
        injectedPdfInspector={inspector}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    // 1. Standalone XML with informational BT-10 note stays GREEN with neutral info box
    const fileInput = screen.getByTestId('erechnung-file-input');
    const xmlFile = new File(
      [new TextEncoder().encode('<?xml version="1.0"?><Invoice/>')],
      'b2b-xrechnung.xml',
      { type: 'application/xml' },
    );
    fireEvent.change(fileInput, { target: { files: [xmlFile] } });

    await waitFor(() => {
      expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
        'data-verdict',
        'green',
      );
    });
    const infoBox = screen.getByTestId('erechnung-info-box');
    expect(infoBox).toHaveClass('tone-info');
    expect(infoBox).toHaveTextContent('BMF 15.10.2025 Rn. 35a');

    // 2. Hybrid PDF with all 5 new consistency mismatch flags highlights each row as mismatch
    const pdfFile = new File(
      [new TextEncoder().encode('%PDF-1.7 tampered fields')],
      'tampered-fields.pdf',
      { type: 'application/pdf' },
    );
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByTestId('erechnung-verdict')).toHaveAttribute(
        'data-verdict',
        'fraud',
      );
    });
    for (const key of ['vat', 'net', 'invoice_number', 'issue_date', 'ust_id']) {
      expect(screen.getByTestId(`diff-row-${key}`)).toHaveAttribute(
        'data-status',
        'mismatch',
      );
    }
  });
});
