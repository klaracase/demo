// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type {
  ErechnungReport,
  WasmErrorEnvelope,
} from '../src/lib/erechnung-runtime.ts';

interface RealWasmModule {
  initSync: (arg: { module: BufferSource | WebAssembly.Module }) => unknown;
  validate_xml_json: (xmlBytes: Uint8Array) => string;
  validate_hybrid_pdf_json: (
    pdfBytes: Uint8Array,
    visualText?: string | null,
  ) => string;
  check_iban_mod97: (iban: string) => boolean;
}

let wasmMod: RealWasmModule;

beforeAll(async () => {
  const jsUrl = pathToFileURL(
    resolve('public/erechnung-wasm/klaracase_erechnung.js'),
  ).href;
  const wasmBytes = readFileSync(
    resolve('public/erechnung-wasm/klaracase_erechnung_bg.wasm'),
  );
  wasmMod = (await import(jsUrl)) as RealWasmModule;
  wasmMod.initSync({ module: wasmBytes });
});

describe('Real klaracase-erechnung WASM integration against bundled synthetic samples', () => {
  it('catches VISUAL_IBAN_MISMATCH on fake-iban-tampered-zugferd.pdf (pure Rust fallback & visual text)', () => {
    const pdfBytes = new Uint8Array(
      readFileSync(resolve('public/samples/fake-iban-tampered-zugferd.pdf')),
    );

    // Pure-Rust fallback (visual_text = null)
    const reportFallback = JSON.parse(
      wasmMod.validate_hybrid_pdf_json(pdfBytes, null),
    ) as ErechnungReport;
    expect(reportFallback.ok).toBe(true);
    expect(reportFallback.ampel).toBe('amber');
    expect(reportFallback.tamper_flags).toContain('VISUAL_IBAN_MISMATCH');
    expect(reportFallback.invoice.vendor_name).toBe('Mustermann Werkzeuge GmbH');
    expect(reportFallback.invoice.invoice_number).toBe('RE-2026-4812');
    expect(reportFallback.invoice.total_gross_cents).toBe(482000);
    expect(reportFallback.invoice.vendor_iban).toBe('DE44500105175407324931');

    // Explicit PDF.js-style visual text containing visible IBAN and matching other 7 fields
    const reportVisual = JSON.parse(
      wasmMod.validate_hybrid_pdf_json(
        pdfBytes,
        [
          'Mustermann Werkzeuge GmbH',
          'USt-IdNr.: DE123456789',
          'Rechnung RE-2026-4812',
          'Rechnungsdatum: 17.12.2026',
          'Nettobetrag: 4.050,42 €',
          'Umsatzsteuer (19 %): 769,58 €',
          'Gesamt Brutto: 4.820,00 €',
          'IBAN: DE89 3704 0044 0532 0130 00',
        ].join('\n'),
      ),
    ) as ErechnungReport;
    expect(reportVisual.ok).toBe(true);
    expect(reportVisual.ampel).toBe('amber');
    expect(reportVisual.tamper_flags).toEqual(['VISUAL_IBAN_MISMATCH']);
    expect(reportVisual.visual_crosscheck_performed).toBe(true);
    expect(reportVisual.info).toEqual([]);
  });

  it('triggers all 5 new XML-vs-PDF consistency mismatch flags when visual PDF layer diverges', () => {
    const pdfBytes = new Uint8Array(
      readFileSync(resolve('public/samples/valid-zugferd-invoice.pdf')),
    );
    const divergedVisualText = [
      'Mustermann Werkzeuge GmbH',
      'USt-IdNr.: DE999888777',
      'Rechnung RE-2026-9999',
      'Rechnungsdatum: 01.01.2026',
      'Nettobetrag: 1.000,00 €',
      'Umsatzsteuer (19 %): 190,00 €',
      'Gesamt Brutto: 4.820,00 €',
      'IBAN: DE89 3704 0044 0532 0130 00',
    ].join('\n');

    const report = JSON.parse(
      wasmMod.validate_hybrid_pdf_json(pdfBytes, divergedVisualText),
    ) as ErechnungReport;
    expect(report.ok).toBe(true);
    expect(report.ampel).toBe('amber');
    expect(report.tamper_flags).toContain('VISUAL_NET_MISMATCH');
    expect(report.tamper_flags).toContain('VISUAL_VAT_MISMATCH');
    expect(report.tamper_flags).toContain('VISUAL_INVOICE_NUMBER_MISMATCH');
    expect(report.tamper_flags).toContain('VISUAL_DATE_MISMATCH');
    expect(report.tamper_flags).toContain('VISUAL_UST_ID_MISMATCH');
  });

  it('emits calm info notice (not amber warning) when XRechnung BuyerReference BT-10 is omitted', () => {
    const xmlStr = readFileSync(
      resolve('public/samples/xrechnung-ubl.xml'),
      'utf-8',
    ).replace(/<cbc:BuyerReference>[^<]*<\/cbc:BuyerReference>/, '');
    const report = JSON.parse(
      wasmMod.validate_xml_json(new TextEncoder().encode(xmlStr)),
    ) as ErechnungReport;

    expect(report.ok).toBe(true);
    expect(report.ampel).toBe('green');
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.info?.length).toBeGreaterThanOrEqual(1);
    expect(report.info?.[0]).toContain('BMF 15.10.2025');
  });

  it('verifies valid-zugferd-invoice.pdf as GREEN with zero tamper flags', () => {
    const pdfBytes = new Uint8Array(
      readFileSync(resolve('public/samples/valid-zugferd-invoice.pdf')),
    );
    const report = JSON.parse(
      wasmMod.validate_hybrid_pdf_json(pdfBytes, null),
    ) as ErechnungReport;

    expect(report.ok).toBe(true);
    expect(report.ampel).toBe('green');
    expect(report.tamper_flags).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.invoice.vendor_iban).toBe('DE89370400440532013000');
    expect(report.invoice.total_gross_cents).toBe(482000);
    expect(wasmMod.check_iban_mod97('DE89370400440532013000')).toBe(true);
    expect(wasmMod.check_iban_mod97('DE00370400440532013000')).toBe(false);
  });

  it('verifies xrechnung-ubl.xml as GREEN XRechnung UBL 2.1', () => {
    const xmlBytes = new Uint8Array(
      readFileSync(resolve('public/samples/xrechnung-ubl.xml')),
    );
    const report = JSON.parse(
      wasmMod.validate_xml_json(xmlBytes),
    ) as ErechnungReport;

    expect(report.ok).toBe(true);
    expect(report.ampel).toBe('green');
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.invoice.erechnung_format).toBe('xrechnung_ubl_invoice');
    expect(report.invoice.erechnung_profile).toBe('XRECHNUNG');
    expect(report.invoice.total_gross_cents).toBe(482000);
    expect(report.invoice.line_items.length).toBeGreaterThanOrEqual(3);
  });

  it('rejects XXE XML declarations with UnsafeXmlDeclaration and plain PDFs with NoEmbeddedXmlFound', () => {
    const xxe = new TextEncoder().encode(
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><Invoice/>',
    );
    const xxeRes = JSON.parse(
      wasmMod.validate_xml_json(xxe),
    ) as WasmErrorEnvelope;
    expect(xxeRes.ok).toBe(false);
    expect(xxeRes.ampel).toBe('red');
    expect(xxeRes.error.error_code).toBe('UnsafeXmlDeclaration');

    const minimalPlainPdf = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\nxref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \ntrailer << /Size 3 /Root 1 0 R >>\nstartxref\n115\n%%EOF\n',
    );
    const pdfRes = JSON.parse(
      wasmMod.validate_hybrid_pdf_json(minimalPlainPdf, null),
    ) as WasmErrorEnvelope;
    expect(pdfRes.ok).toBe(false);
    expect(pdfRes.ampel).toBe('red');
    expect(pdfRes.error.error_code).toBe('NoEmbeddedXmlFound');
  });
});

describe('Strict CSP hygiene (zero inline styles in React components)', () => {
  it('contains zero style={...} attributes in src/components/*.tsx and src/App.tsx', () => {
    const compDir = resolve('src/components');
    const files = [
      resolve('src/App.tsx'),
      ...readdirSync(compDir)
        .filter((f) => f.endsWith('.tsx'))
        .map((f) => resolve(compDir, f)),
    ];
    for (const file of files) {
      const src = readFileSync(file, 'utf-8');
      expect(src, `Inline style found in ${file}`).not.toMatch(/\bstyle=\s*\{/);
    }
  });
});
