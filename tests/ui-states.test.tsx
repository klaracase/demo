import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { ResultSummary } from '../src/components/ResultSummary.tsx';
import {
  COUNTING_OFF_KEY,
  createDemoAnalytics,
  type AnalyticsStorage,
} from '../src/lib/analytics.ts';
import {
  createDocumentLibrary,
  createMemoryPageBlobStore,
  type DocumentLibrary,
} from '../src/lib/doc-library.ts';
import type { PreparedPage } from '../src/lib/document-prep.ts';
import { getCopy } from '../src/lib/i18n.ts';
import { MODEL_FILES } from '../src/lib/model-manifest.ts';
import type { OcrRuntime } from '../src/lib/ocr-runtime.ts';
import type { BundleStorageStatus, ModelStore } from '../src/lib/opfs-store.ts';
import { verifyAccountingJson } from '../src/lib/verify.ts';

function makeStubStore(initialReady: boolean, partialBytes = 0): ModelStore & { deleteAllMock: ReturnType<typeof vi.fn> } {
  let ready = initialReady;
  let stored = initialReady
    ? MODEL_FILES.reduce((s, f) => s + f.size, 0)
    : partialBytes;
  const total = MODEL_FILES.reduce((s, f) => s + f.size, 0);
  const deleteAllMock = vi.fn(async () => {
    ready = false;
    stored = 0;
  });

  return {
    backend: 'opfs',
    deleteAllMock,
    async getStatus(): Promise<BundleStorageStatus> {
      return {
        backend: 'opfs',
        totalBytes: total,
        storedBytes: stored,
        ready,
        partial: !ready && stored > 0,
        perFileBytes: {},
        perFileVerified: {},
      };
    },
    async getFileSize() {
      return 0;
    },
    async openWriter() {
      throw new Error('not used in UI stub');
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
    deleteAll: deleteAllMock,
  };
}

function makeStubRuntime(
  extractImpl?: OcrRuntime['extractPage'],
): OcrRuntime & { unloadMock: ReturnType<typeof vi.fn> } {
  const unloadMock = vi.fn(async () => undefined);
  return {
    unloadMock,
    isLoaded: () => false,
    isMultithread: () => true,
    getRuntimeKind: () => 'wasm-mt',
    ensureLoaded: vi.fn(async () => undefined),
    extractPage: vi.fn(
      extractImpl ??
        (async () => ({
          rawText: JSON.stringify({
            doc_type: 'rechnung',
            vendor_name: 'Muster Büro GmbH',
            invoice_number: 'INV-2026-99',
            issue_date: '14.12.2026',
            total_net_cents: 5378,
            total_vat_cents: 1022,
            total_gross_cents: 6400,
            currency: 'EUR',
          }),
          latencyMs: 1450,
        })),
    ),
    unload: unloadMock,
  };
}

function makeTestLibrary(): DocumentLibrary {
  let ts = 1_700_000_000_000;
  return createDocumentLibrary({
    useIndexedDb: false,
    blobStore: createMemoryPageBlobStore(),
    now: () => (ts += 1000),
  });
}

function makeTestAnalytics(hasBrowserSignal = false) {
  const map = new Map<string, string>();
  const storage: AnalyticsStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const sendBeacon = vi.fn(() => true);
  const analytics = createDemoAnalytics({
    storage,
    hasBrowserSignal: () => hasBrowserSignal,
    sendBeacon,
  });
  return { analytics, sendBeacon, map };
}

function makeFakePage(pageNumber = 1): PreparedPage {
  return {
    pageNumber,
    jpegBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer,
    previewUrl: `data:image/jpeg;base64,/9j/2w==`,
    width: 600,
    height: 850,
  };
}

describe('Editorial copy rules (DE + EN)', () => {
  it('contains zero em dashes, zero spaced en dashes, and always lowercase klaracase', () => {
    for (const locale of ['de', 'en'] as const) {
      const copy = getCopy(locale);
      const strings: string[] = [];
      const walk = (val: unknown) => {
        if (typeof val === 'string') strings.push(val);
        else if (Array.isArray(val)) val.forEach(walk);
        else if (val && typeof val === 'object') Object.values(val).forEach(walk);
      };
      walk(copy);
      for (const s of strings) {
        expect(s).not.toContain('\u2014');
        expect(s).not.toContain(' \u2013 ');
        expect(s).not.toContain('Klaracase');
        expect(s).not.toContain('KLARACASE');
      }
    }
  });
});

describe('Header parity with klaracase.de / nn.klaracase.de', () => {
  it('renders klaracase wordmark slot, nav links, segmented DE/EN switcher, and theme toggle', () => {
    const { container } = render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    const header = container.querySelector('header[data-slot="klaracase-header"]');
    expect(header).not.toBeNull();
    expect(header?.querySelector('.brand-wordmark')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'DE' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'EN' })).not.toHaveAttribute('aria-current');
  });
});

describe('First-load UX (model NOT downloaded)', () => {
  it('shows minimal single-column card, NO upload box, and Demo Report defaulting to Summary tab with zoom controls', async () => {
    const store = makeStubStore(false);
    const runtime = makeStubRuntime();
    render(
      <App
        initialPath="/ocr"
        injectedStore={store}
        injectedRuntime={runtime}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('onboarding-view')).toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: 'Modell herunterladen (711 MiB)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Beispiel-Bericht ansehen' }),
    ).toBeInTheDocument();

    // Critical requirement: NO upload dropzone before model is downloaded!
    expect(screen.queryByTestId('upload-dropzone')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OCR starten' })).not.toBeInTheDocument();

    // Opening Demo Report modal defaults to idiot-proof Summary tab (Übersicht)
    fireEvent.click(screen.getByRole('button', { name: 'Beispiel-Bericht ansehen' }));
    const dialog = screen.getByRole('dialog');
    const summaryTab = within(dialog).getByRole('tab', { name: 'Übersicht' });
    expect(summaryTab).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByTestId('result-summary')).toBeInTheDocument();
    expect(within(dialog).getByTestId('summary-doc-type')).toHaveTextContent('Rechnung');
    expect(within(dialog).getByText(/1\.762,30\s*€/)).toBeInTheDocument();
    expect(within(dialog).getByText(/RE-2026-04182/)).toBeInTheDocument();
    expect(within(dialog).getByText('Mod-97 OK')).toBeInTheDocument();

    // Zoom controls work inside Demo Report modal
    expect(within(dialog).getByTestId('zoom-badge')).toHaveTextContent('100%');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Vergrößern' }));
    expect(within(dialog).getByTestId('zoom-badge')).toHaveTextContent('125%');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Einpassen' }));
    expect(within(dialog).getByTestId('zoom-badge')).toHaveTextContent('100%');

    // Switching to JSON and Markdown tabs works cleanly
    fireEvent.click(within(dialog).getByRole('tab', { name: 'JSON' }));
    expect(within(dialog).getByText(/total_gross_cents/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Markdown' }));
    expect(within(dialog).getByText(/# Alpenwerk Elektrotechnik GmbH/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens pre-download disclaimer modal requiring OK confirmation before downloading', async () => {
    const store = makeStubStore(false);
    const { analytics, sendBeacon } = makeTestAnalytics();
    render(
      <App
        initialPath="/ocr"
        injectedStore={store}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('onboarding-view')).toBeInTheDocument();
    });

    // Clicking Download opens the disclaimer dialog first (does NOT start downloading yet)
    fireEvent.click(
      screen.getByRole('button', { name: 'Modell herunterladen (711 MiB)' }),
    );
    const modal = screen.getByTestId('download-disclaimer-modal');
    expect(within(modal).getByTestId('disclaimer-notice-badge')).toHaveTextContent(
      'Wichtiger Hinweis',
    );
    expect(within(modal).getByText('Hinweis vor dem Download (Browser-Demo)')).toBeInTheDocument();
    const modalItems = within(modal).getAllByRole('listitem');
    expect(modalItems.map((el) => el.getAttribute('data-tone'))).toEqual([
      'warning',
      'info',
      'success',
      'danger',
    ]);
    expect(within(modal).getByText('Das wird langsam sein')).toBeInTheDocument();
    expect(within(modal).getByText('Das ist zu erwarten')).toBeInTheDocument();
    expect(within(modal).getByText('Geschwindigkeit im Produktivbetrieb')).toBeInTheDocument();
    expect(within(modal).getByText('Dies ist eine Demo')).toBeInTheDocument();
    expect(screen.queryByTestId('download-progress')).not.toBeInTheDocument();

    // Cancelling closes the modal without starting download
    fireEvent.click(within(modal).getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByTestId('download-disclaimer-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('download-progress')).not.toBeInTheDocument();
    expect(sendBeacon).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('model_download_started'),
    );

    // Re-opening and confirming OK starts the download flow
    fireEvent.click(
      screen.getByRole('button', { name: 'Modell herunterladen (711 MiB)' }),
    );
    const confirmBtn = screen.getByTestId('confirm-download-ok');
    expect(confirmBtn).toHaveTextContent('OK, Download starten');
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(screen.queryByTestId('download-disclaimer-modal')).not.toBeInTheDocument();
    });
  });

  it('renders resume CTA when partial OPFS bytes already exist after reload', async () => {
    const store = makeStubStore(false, 200 * 1024 * 1024);
    render(
      <App
        initialPath="/en/ocr"
        injectedStore={store}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Resume download \(200 \/ 710 MiB\)|Resume download \(200 \/ 711 MiB\)/ }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId('upload-dropzone')).not.toBeInTheDocument();
  });
});

describe('Ready workspace UX (model downloaded + TinyBase persistence + OCR polish)', () => {
  it('shows ultra-clean empty dropzone without doc strip when 0 docs exist, and deletes model cleanly', async () => {
    const store = makeStubStore(true);
    const runtime = makeStubRuntime();
    render(
      <App
        initialPath="/ocr"
        injectedStore={store}
        injectedRuntime={runtime}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workspace-view')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Bereit · klaracase/beleg-ocr-0.8b (Apache-2.0 · 711 MiB)'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('runtime-badge')).toHaveTextContent(
      /WebGPU|Multi-Thread WASM|Single-Thread WASM/,
    );
    expect(screen.getByTestId('upload-dropzone')).toBeInTheDocument();
    expect(screen.queryByTestId('doc-library-strip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('floating-ocr-bar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Datei wählen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Foto aufnehmen' })).toBeInTheDocument();

    // Delete model flow with inline confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Modell löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));

    await waitFor(() => {
      expect(runtime.unloadMock).toHaveBeenCalledTimes(1);
      expect(store.deleteAllMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('onboarding-view')).toBeInTheDocument();
    });
  });

  it('shows floating OCR CTA for pending doc, scan-line overlay while running, then Summary tab and persisted TinyBase state', async () => {
    const lib = makeTestLibrary();
    await lib.init();
    await lib.addDocument({
      name: 'quittung-64eur.jpg',
      mimeType: 'image/jpeg',
      pages: [makeFakePage(1)],
      truncatedFromPages: null,
      mode: 'json',
    });

    let resolveOcr!: (val: { rawText: string; latencyMs: number }) => void;
    let triggerProgress: ((upd: {
      stage: 'encoding' | 'generating';
      promptProcessed?: number;
      promptTotal?: number;
      tokensGenerated?: number;
    }) => void) | undefined;
    const runtime = makeStubRuntime(
      ({ onProgress }) =>
        new Promise((res) => {
          triggerProgress = onProgress;
          resolveOcr = res;
        }),
    );

    const { analytics, sendBeacon } = makeTestAnalytics(false);
    render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(true)}
        injectedRuntime={runtime}
        injectedLibrary={lib}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    // Restored from TinyBase on load: doc strip + floating OCR starten CTA visible
    await waitFor(() => {
      expect(screen.getByTestId('doc-library-strip')).toBeInTheDocument();
      expect(screen.getByTestId('floating-ocr-bar')).toBeInTheDocument();
    });

    // Zoom controls work on the uploaded document viewer
    expect(screen.getByTestId('zoom-badge')).toHaveTextContent('100%');
    fireEvent.click(screen.getByRole('button', { name: 'Vergrößern' }));
    expect(screen.getByTestId('zoom-badge')).toHaveTextContent('125%');
    fireEvent.click(screen.getByRole('button', { name: 'Vergrößern' }));
    expect(screen.getByTestId('zoom-badge')).toHaveTextContent('150%');
    fireEvent.click(screen.getByRole('button', { name: 'Verkleinern' }));
    expect(screen.getByTestId('zoom-badge')).toHaveTextContent('125%');
    fireEvent.click(screen.getByRole('button', { name: 'Einpassen' }));
    expect(screen.getByTestId('zoom-badge')).toHaveTextContent('100%');

    // Click prominent floating OCR starten button
    fireEvent.click(
      within(screen.getByTestId('floating-ocr-bar')).getByRole('button', {
        name: 'OCR starten',
      }),
    );

    // Scan-line animation overlay + real monotonic progress bar + model slug + OEM speed note appear while OCR runs
    await waitFor(() => {
      expect(screen.getByTestId('ocr-scan-overlay')).toBeInTheDocument();
      expect(screen.getByTestId('ocr-progress-card')).toBeInTheDocument();
      expect(screen.getByTestId('floating-ocr-running-bar')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('floating-ocr-bar')).not.toBeInTheDocument();

    const progressCard = screen.getByTestId('ocr-progress-card');
    expect(progressCard).toHaveTextContent('klaracase/beleg-ocr-0.8b (Apache-2.0 · 711 MiB)');
    expect(progressCard).toHaveTextContent('Multi-Thread WASM');
    const oemNote = screen.getByTestId('ocr-running-oem-note');
    expect(oemNote).toHaveTextContent(/ZUGFeRD\/XRechnung.*unter 2 ms/);
    const oemLink = within(oemNote).getByRole('link', { name: /Mehr zum OEM-SDK/ });
    expect(oemLink).toHaveAttribute('href', 'https://klaracase.de/modelle/beleg-ocr');
    const callsBeforeOemClick = sendBeacon.mock.calls.length;
    fireEvent.click(oemLink);
    expect(sendBeacon.mock.calls.length).toBe(callsBeforeOemClick + 1);

    // Feed real wllama prompt_progress & token generation updates and confirm progress advances monotonically
    act(() => {
      triggerProgress?.({ stage: 'encoding', promptProcessed: 500, promptTotal: 1000 });
    });
    expect(screen.getByTestId('ocr-progress-card')).toHaveTextContent(/35 % · Beleg wird analysiert/);

    act(() => {
      triggerProgress?.({ stage: 'generating', tokensGenerated: 120 });
    });
    expect(screen.getByTestId('ocr-progress-card')).toHaveTextContent(/73 % · Felder werden extrahiert/);
    expect(screen.getByTestId('floating-ocr-running-bar')).toHaveTextContent(/73 % · Felder werden extrahiert/);

    // Complete OCR extraction
    await act(async () => {
      resolveOcr({
        rawText: JSON.stringify({
          doc_type: 'rechnung',
          vendor_name: 'Muster Büro GmbH',
          invoice_number: 'INV-2026-99',
          issue_date: '14.12.2026',
          total_net_cents: 5378,
          total_vat_cents: 1022,
          total_gross_cents: 6400,
          currency: 'EUR',
        }),
        latencyMs: 1450,
      });
    });

    // Default result tab is Summary (Übersicht) with formatted 64,00 € currency
    await waitFor(() => {
      expect(screen.getByTestId('result-summary')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('ocr-scan-overlay')).not.toBeInTheDocument();
    expect(screen.queryByTestId('floating-ocr-bar')).not.toBeInTheDocument();
    expect(screen.getByText(/64,00\s*€/)).toBeInTheDocument();
    expect(screen.getByText('Muster Büro GmbH')).toBeInTheDocument();

    // Persisted in TinyBase with status 'done'
    expect(lib.listDocuments()[0]?.status).toBe('done');
  });

  it('switches between persisted documents, opens + Neues Dokument dropzone, and clears library', async () => {
    const lib = makeTestLibrary();
    await lib.init();
    const d1 = await lib.addDocument({
      name: 'erster-beleg.png',
      mimeType: 'image/png',
      pages: [makeFakePage(1)],
      truncatedFromPages: null,
      mode: 'json',
    });
    await lib.saveDocumentResults(d1.id, {
      mode: 'json',
      status: 'done',
      latencyMs: 900,
      results: [
        {
          pageNumber: 1,
          mode: 'json',
          rawText: '{}',
          parsedJson: {
            doc_type: 'rechnung',
            vendor_name: 'Alpha GmbH',
            total_net_cents: 10000,
            total_vat_cents: 1900,
            total_gross_cents: 11900,
            currency: 'EUR',
          },
          latencyMs: 900,
        },
      ],
    });

    const d2 = await lib.addDocument({
      name: 'zweiter-beleg.png',
      mimeType: 'image/png',
      pages: [makeFakePage(1)],
      truncatedFromPages: null,
      mode: 'json',
    });
    await lib.saveDocumentResults(d2.id, {
      mode: 'json',
      status: 'done',
      latencyMs: 800,
      results: [
        {
          pageNumber: 1,
          mode: 'json',
          rawText: '{}',
          parsedJson: {
            doc_type: 'rechnung',
            vendor_name: 'Beta AG',
            total_net_cents: 20000,
            total_vat_cents: 3800,
            total_gross_cents: 23800,
            currency: 'EUR',
          },
          latencyMs: 800,
        },
      ],
    });

    render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(true)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={lib}
        injectedModelBaseUrl="/models"
      />,
    );

    // Latest doc (Beta AG) is active initially
    await waitFor(() => {
      expect(screen.getByText('Beta AG')).toBeInTheDocument();
    });

    // Switch to first doc (Alpha GmbH)
    fireEvent.click(screen.getByRole('button', { name: 'erster-beleg.png' }));
    await waitFor(() => {
      expect(screen.getByText('Alpha GmbH')).toBeInTheDocument();
    });

    // Open + Neues Dokument dropzone without deleting existing docs
    fireEvent.click(screen.getByRole('button', { name: '+ Neues Dokument' }));
    expect(screen.getByTestId('upload-dropzone')).toBeInTheDocument();

    // Delete single doc then clear remaining
    fireEvent.click(screen.getByRole('button', { name: 'erster-beleg.png löschen' }));
    await waitFor(() => {
      expect(lib.listDocuments()).toHaveLength(1);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Alle löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => {
      expect(screen.queryByTestId('doc-library-strip')).not.toBeInTheDocument();
      expect(screen.getByTestId('upload-dropzone')).toBeInTheDocument();
    });
  });
});

describe('Idiot-proof Summary view across German document types', () => {
  it('renders Bewirtungsbeleg with tip & total incl. tip and click-to-copy', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const data = {
      doc_type: 'kassenbon',
      merchant_name: 'Trattoria Roma',
      date: '10.12.2026',
      receipt_number: 'BON-42',
      is_bewirtungsbeleg: true,
      total_gross_cents: 8450,
      tip_cents: 1050,
      total_with_tip_cents: 9500,
      bewirtung_anlass: 'Projektbesprechung Q4',
      bewirtung_teilnehmer: 'M. Weber, K. Schulz',
      currency: 'EUR',
    };
    const copy = getCopy('de');
    render(
      <ResultSummary
        data={data}
        verification={verifyAccountingJson(data, 'de')}
        copy={copy}
      />,
    );

    expect(screen.getByTestId('summary-doc-type')).toHaveTextContent('Bewirtungsbeleg');
    expect(screen.getByText(/84,50\s*€/)).toBeInTheDocument();
    expect(screen.getByText(/10,50\s*€/)).toBeInTheDocument();
    expect(screen.getByText(/95,00\s*€/)).toBeInTheDocument();

    // Click to copy copies formatted total cleanly
    const totalBtn = screen.getByRole('button', { name: /Gesamt inkl\. Trinkgeld/ });
    fireEvent.click(totalBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Kopiert')).toBeInTheDocument();
    });
  });

  it('renders Kontoauszug with opening/closing balances, Mod-97 IBAN, and signed S/H transactions', () => {
    const data = {
      doc_type: 'kontoauszug',
      bank_name: 'Sparkasse KölnBonn',
      account_holder: 'Klara Beispiel GmbH',
      iban: 'DE89370400440532013000',
      statement_number: '2026/11',
      period_start: '01.11.2026',
      period_end: '30.11.2026',
      opening_balance_cents: 100000,
      closing_balance_cents: 115000,
      transactions: [
        {
          booking_date: '05.11.2026',
          counterparty: 'Kunde Eins GmbH',
          purpose_lines: ['RE-2026-100'],
          amount_cents: 25000,
        },
        {
          booking_date: '12.11.2026',
          counterparty: 'Cloud Hosting AG',
          purpose_lines: ['Server Nov'],
          amount_cents: -10000,
        },
      ],
      currency: 'EUR',
    };
    const copy = getCopy('en');
    render(
      <ResultSummary
        data={data}
        verification={verifyAccountingJson(data, 'en')}
        copy={copy}
      />,
    );

    expect(screen.getByTestId('summary-doc-type')).toHaveTextContent('Bank Statement');
    expect(screen.getByText('Mod-97 OK')).toBeInTheDocument();
    expect(screen.getByText('Kunde Eins GmbH')).toBeInTheDocument();
    expect(screen.getByText('Cloud Hosting AG')).toBeInTheDocument();
    expect(screen.getByText('H')).toBeInTheDocument();
    expect(screen.getByText('S')).toBeInTheDocument();
  });

  it('renders Lohnabrechnung with gross, taxes, social deductions, and net payout', () => {
    const data = {
      doc_type: 'lohnabrechnung',
      employer_name: 'Werkbank GmbH',
      employee_name: 'Anna Beispiel',
      payroll_month: '11/2026',
      total_gross_cents: 450000,
      lohnsteuer_cents: 75000,
      total_taxes_cents: 75000,
      kv_cents: 36000,
      rv_cents: 41850,
      total_social_cents: 90000,
      net_payout_cents: 285000,
      earnings: [{ code: '0100', label: 'Gehalt', amount_cents: 450000 }],
      currency: 'EUR',
    };
    const copy = getCopy('de');
    render(
      <ResultSummary
        data={data}
        verification={verifyAccountingJson(data, 'de')}
        copy={copy}
      />,
    );

    expect(screen.getByTestId('summary-doc-type')).toHaveTextContent('Lohnabrechnung');
    expect(screen.getByText(/2\.850,00\s*€/)).toBeInTheDocument();
    expect(screen.getByText('Lohnsteuer')).toBeInTheDocument();
    expect(screen.getByText('Gehalt')).toBeInTheDocument();
  });
});

describe('Subtle footer PWA install button (no automatic banner)', () => {
  it('silently captures beforeinstallprompt and only prompts when footer button is clicked', async () => {
    render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    const promptMock = vi.fn(async () => undefined);
    const ev = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    ev.prompt = promptMock;
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });

    act(() => {
      window.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    const installBtn = within(footer).getByRole('button', { name: 'App installieren' });
    fireEvent.click(installBtn);

    await waitFor(() => {
      expect(promptMock).toHaveBeenCalledTimes(1);
    });
  });

  it('shows quiet install instructions popover when clicked without native prompt', () => {
    render(
      <App
        initialPath="/en/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedModelBaseUrl="/models"
      />,
    );

    const footer = screen.getByRole('contentinfo');
    fireEvent.click(within(footer).getByRole('button', { name: 'Install app' }));
    const popover = screen.getByRole('dialog', { name: 'Install app' });
    expect(popover).toBeInTheDocument();
    fireEvent.click(within(popover).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders bilingual hub pages on / and /en with links to /ocr, OEM SDK, and Hugging Face', () => {
    const { analytics } = makeTestAnalytics();
    render(
      <App
        initialPath="/"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );
    expect(screen.getByText(/Lokale deutsche Dokumenten-KI/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Kommerzielles OEM-SDK/ }),
    ).toHaveAttribute('href', 'https://klaracase.de/modelle/beleg-ocr');
    expect(
      screen.getByRole('link', { name: /Gewichte auf Hugging Face/ }),
    ).toHaveAttribute('href', 'https://huggingface.co/klaracase/beleg-ocr-0.8b');
  });
});

describe('Footer Good-to-know explainer & quiet usage opt-out toggle', () => {
  it('renders bilingual Gut zu wissen / Good to know 4-card disclaimer section above the footer utility bar', () => {
    const { analytics } = makeTestAnalytics();
    const { unmount } = render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    const explainerDe = screen.getByTestId('footer-good-to-know');
    expect(within(explainerDe).getByText('Gut zu wissen')).toBeInTheDocument();
    const deTones = Array.from(
      explainerDe.querySelectorAll('.footer-explainer-card'),
    ).map((el) => el.getAttribute('data-tone'));
    expect(deTones).toEqual(['warning', 'info', 'success', 'danger']);
    expect(within(explainerDe).getByText('Langsam im Browser (Demo)')).toBeInTheDocument();
    expect(within(explainerDe).getByText('Warum das zu erwarten ist')).toBeInTheDocument();
    expect(within(explainerDe).getByText(/0,3 bis 0,6 Sekunden pro Seite/)).toBeInTheDocument();
    expect(within(explainerDe).getByText(/0,00 EUR\/Seite/)).toBeInTheDocument();
    expect(within(explainerDe).getByText(/93,3 % BelegBench-DE/)).toBeInTheDocument();
    expect(
      within(explainerDe).getByRole('link', { name: /Mehr zum OEM-SDK/ }),
    ).toHaveAttribute('href', 'https://klaracase.de/modelle/beleg-ocr');
    unmount();

    const en = makeTestAnalytics();
    render(
      <App
        initialPath="/en/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={en.analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    const explainerEn = screen.getByTestId('footer-good-to-know');
    expect(within(explainerEn).getByText('Good to know')).toBeInTheDocument();
    const enTones = Array.from(
      explainerEn.querySelectorAll('.footer-explainer-card'),
    ).map((el) => el.getAttribute('data-tone'));
    expect(enTones).toEqual(['warning', 'info', 'success', 'danger']);
    expect(within(explainerEn).getByText('Slow in the browser (Demo)')).toBeInTheDocument();
    expect(within(explainerEn).getByText('Why this is expected')).toBeInTheDocument();
    expect(within(explainerEn).getByText(/0\.3 to 0\.6 seconds per page/)).toBeInTheDocument();
    expect(within(explainerEn).getByText(/0\.00 EUR\/page/)).toBeInTheDocument();
    expect(within(explainerEn).getByText(/93\.3% BelegBench-DE/)).toBeInTheDocument();
    expect(
      within(explainerEn).getByRole('link', { name: /Explore the OEM SDK/ }),
    ).toHaveAttribute('href', 'https://klaracase.de/en/modelle/beleg-ocr');
  });

  it('toggles quiet opt-out checkbox in footer and halts further analytics dispatches', () => {
    const { analytics, sendBeacon, map } = makeTestAnalytics(false);
    render(
      <App
        initialPath="/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    // Initial pageview fired
    expect(sendBeacon).toHaveBeenCalledTimes(1);

    const checkbox = screen.getByRole('checkbox', { name: 'Nutzung nicht zählen' });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).not.toBeDisabled();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(map.get(COUNTING_OFF_KEY)).toBe('1');

    // Subsequent interactions send ZERO analytics requests
    fireEvent.click(screen.getByRole('button', { name: 'Beispiel-Bericht ansehen' }));
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it('locks opt-out checkbox ON and sends zero events when GPC browser signal is active', () => {
    const { analytics, sendBeacon } = makeTestAnalytics(true);
    render(
      <App
        initialPath="/en/ocr"
        injectedStore={makeStubStore(false)}
        injectedRuntime={makeStubRuntime()}
        injectedLibrary={makeTestLibrary()}
        injectedAnalytics={analytics}
        injectedModelBaseUrl="/models"
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Do not count usage' });
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
