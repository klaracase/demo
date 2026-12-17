import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalyticsPath,
  DemoAnalytics,
  ErechnungSampleId,
  OutboundTarget,
} from '../lib/analytics.ts';
import {
  inspectPdfInBrowser,
  type PdfInspector,
  type PdfVisualInspection,
} from '../lib/erechnung-pdf.ts';
import {
  isLikelyXmlBytes,
  isPdfBytes,
  isWasmErrorEnvelope,
  type ErechnungReport,
  type ErechnungRuntime,
  type WasmErrorEnvelope,
  type WasmValidationResponse,
} from '../lib/erechnung-runtime.ts';
import { extractVisualPdfFacts } from '../lib/erechnung-visual.ts';
import type { AppCopy } from '../lib/i18n.ts';
import { validateIban } from '../lib/verify.ts';
import { JsonHighlighter } from './JsonHighlighter.tsx';
import { formatCurrencyCents, formatIbanGrouped } from './ResultSummary.tsx';

export interface ErechnungPageProps {
  copy: AppCopy;
  canonicalPath: AnalyticsPath;
  runtime: ErechnungRuntime;
  pdfInspector?: PdfInspector;
  analytics: DemoAnalytics;
  onNavigate: (path: string) => void;
}

interface SampleDefinition {
  id: ErechnungSampleId;
  url: string;
  fileName: string;
  tone: 'danger' | 'success' | 'neutral';
  testId: string;
}

const FAKE_IBAN_SAMPLE_URL = '/samples/fake-iban-tampered-zugferd.pdf';
const FAKE_IBAN_DOWNLOAD_NAME = 'klaracase-fake-iban-test-invoice.pdf';

const SAMPLES: readonly SampleDefinition[] = [
  {
    id: 'fake-iban',
    url: FAKE_IBAN_SAMPLE_URL,
    fileName: 'fake-iban-tampered-zugferd.pdf',
    tone: 'danger',
    testId: 'sample-fake-iban',
  },
  {
    id: 'valid-zugferd',
    url: '/samples/valid-zugferd-invoice.pdf',
    fileName: 'valid-zugferd-invoice.pdf',
    tone: 'success',
    testId: 'sample-valid-zugferd',
  },
  {
    id: 'xrechnung-ubl',
    url: '/samples/xrechnung-ubl.xml',
    fileName: 'xrechnung-ubl.xml',
    tone: 'neutral',
    testId: 'sample-xrechnung',
  },
];

interface CheckOutcome {
  fileName: string;
  fileSizeBytes: number;
  inputKind: 'pdf' | 'xml';
  sampleId: ErechnungSampleId | null;
  response: WasmValidationResponse;
  rawJson: string;
  elapsedMs: number;
  visualInspection: PdfVisualInspection | null;
}

interface ConsistencyRow {
  key: string;
  title: string;
  pdfValue: string;
  xmlValue: string;
  status: 'match' | 'mismatch' | 'neutral';
  pdfTestId?: string;
  xmlTestId?: string;
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Failed to read file bytes'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

function formatErechnungFormatLabel(raw: string): string {
  switch (raw.toLowerCase()) {
    case 'zugferd_cii':
      return 'ZUGFeRD / CII';
    case 'xrechnung_cii':
      return 'XRechnung CII';
    case 'xrechnung_ubl_invoice':
      return 'XRechnung UBL 2.1';
    case 'xrechnung_ubl_creditnote':
      return 'XRechnung UBL 2.1 (CreditNote)';
    default:
      return raw;
  }
}

function formatMs(ms: number, locale: 'de' | 'en'): string {
  const fixed = ms < 10 ? ms.toFixed(1) : Math.round(ms).toString();
  return locale === 'de' ? fixed.replace('.', ',') : fixed;
}

function formatFileSize(bytes: number, locale: 'de' | 'en'): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  const formatted = kb < 100 ? kb.toFixed(1) : Math.round(kb).toString();
  return `${locale === 'de' ? formatted.replace('.', ',') : formatted} KB`;
}

function formatErrorDetail(
  err: WasmErrorEnvelope['error'],
  copy: AppCopy,
): { summary: string; detail: string | null } {
  const summary =
    copy.erechnung.errorMessages[err.error_code] ??
    copy.erechnung.verdictRedLead;
  if (typeof err.message === 'string' && err.message.trim().length > 0) {
    return { summary, detail: err.message };
  }
  if (
    err.message &&
    typeof err.message === 'object' &&
    typeof err.message.actual_bytes === 'number' &&
    typeof err.message.max_bytes === 'number'
  ) {
    return {
      summary,
      detail: `${err.message.actual_bytes} / ${err.message.max_bytes} bytes`,
    };
  }
  return { summary, detail: null };
}

function CopyableMetaField({
  label,
  value,
  copyText,
  copiedLabel,
  badge,
  badgeTone,
  mono,
  highlight,
}: {
  label: string;
  value: string;
  copyText?: string;
  copiedLabel: string;
  badge?: string;
  badgeTone?: 'ok' | 'fail' | 'neutral';
  mono?: boolean;
  highlight?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(copyText ?? value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  };

  return (
    <button
      type="button"
      className={`summary-field${highlight ? ' summary-field-highlight' : ''}`}
      onClick={() => void handleClick()}
      title={value}
    >
      <span className="summary-field-top">
        <span className="summary-field-label">{label}</span>
        {copied ? (
          <span className="summary-copied-tag">{copiedLabel}</span>
        ) : badge ? (
          <span className={`summary-mini-badge ${badgeTone ?? 'neutral'}`}>
            {badge}
          </span>
        ) : null}
      </span>
      <span className={`summary-field-val${mono ? ' mono' : ''}`}>{value}</span>
    </button>
  );
}

export function ErechnungPage({
  copy,
  canonicalPath,
  runtime,
  pdfInspector = inspectPdfInBrowser,
  analytics,
  onNavigate,
}: ErechnungPageProps) {
  const E = copy.erechnung;
  const L = copy.summaryLabels;
  const ocrPath = copy.locale === 'en' ? '/en/ocr' : '/ocr';

  const [wasmStatus, setWasmStatus] = useState<'loading' | 'ready' | 'error'>(
    () => (runtime.isReady() ? 'ready' : 'loading'),
  );
  const [wasmErrorMsg, setWasmErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const [jsonExpanded, setJsonExpanded] = useState(false);
  const [jsonCopied, setJsonCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const checkSeqRef = useRef(0);

  // Instant, zero-modal WASM warmup on mount
  useEffect(() => {
    let active = true;
    if (runtime.isReady()) {
      setWasmStatus('ready');
      return;
    }
    setWasmStatus('loading');
    runtime
      .ensureReady()
      .then(() => {
        if (active) {
          setWasmStatus('ready');
          setWasmErrorMsg(null);
        }
      })
      .catch((err) => {
        if (active) {
          setWasmStatus('error');
          setWasmErrorMsg(err instanceof Error ? err.message : E.wasmError);
        }
      });
    return () => {
      active = false;
    };
  }, [runtime, E.wasmError]);

  // Paint rendered page-1 preview onto the visible <canvas>
  useEffect(() => {
    const dest = canvasRef.current;
    const src = outcome?.visualInspection?.previewCanvas ?? null;
    if (!dest || !src) return;
    dest.width = src.width;
    dest.height = src.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.drawImage(src, 0, 0);
  }, [outcome]);

  const trackOutbound = (target: OutboundTarget) => {
    analytics.track({
      event: 'outbound_click',
      target,
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  const trackSampleDownload = () => {
    analytics.track({
      event: 'sample_downloaded',
      sample_id: 'fake-iban',
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  const runValidation = useCallback(
    async (
      bytes: Uint8Array,
      fileName: string,
      sampleId: ErechnungSampleId | null,
    ) => {
      const seq = ++checkSeqRef.current;
      setInputError(null);
      setChecking(true);
      setJsonExpanded(false);
      setJsonCopied(false);

      try {
        await runtime.ensureReady();
        if (checkSeqRef.current !== seq) return;
        setWasmStatus('ready');
        setWasmErrorMsg(null);

        const pdf = isPdfBytes(bytes) || fileName.toLowerCase().endsWith('.pdf');
        const xml = !pdf && isLikelyXmlBytes(bytes, fileName);

        if (!pdf && !xml) {
          setInputError(E.unsupportedFile);
          return;
        }

        let visualInspection: PdfVisualInspection | null = null;
        if (pdf) {
          try {
            visualInspection = await pdfInspector(bytes);
          } catch {
            // Gracefully fall back to pure-Rust PDF text extraction in WASM.
            visualInspection = null;
          }
          if (checkSeqRef.current !== seq) return;
        }

        const result = pdf
          ? await runtime.validateHybridPdf(
              bytes,
              visualInspection?.visualText ?? null,
            )
          : await runtime.validateXml(bytes);

        if (checkSeqRef.current !== seq) return;

        const inputKind: 'pdf' | 'xml' = pdf ? 'pdf' : 'xml';
        setOutcome({
          fileName,
          fileSizeBytes: bytes.byteLength,
          inputKind,
          sampleId,
          response: result.response,
          rawJson: result.rawJson,
          elapsedMs: result.elapsedMs,
          visualInspection,
        });

        const hasTamper =
          !isWasmErrorEnvelope(result.response) &&
          result.response.tamper_flags.length > 0;

        analytics.track({
          event: 'erechnung_checked',
          input_kind: inputKind,
          source: sampleId ? 'sample' : 'upload',
          ampel: result.response.ampel,
          tamper: hasTamper ? 'detected' : 'none',
          path: canonicalPath,
          locale: copy.locale,
        });
      } catch (err) {
        if (checkSeqRef.current !== seq) return;
        const msg = err instanceof Error ? err.message : E.wasmError;
        setInputError(msg);
      } finally {
        if (checkSeqRef.current === seq) {
          setChecking(false);
        }
      }
    },
    [
      runtime,
      pdfInspector,
      analytics,
      canonicalPath,
      copy.locale,
      E.unsupportedFile,
      E.wasmError,
    ],
  );

  const handleFileChosen = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      const buf = await readFileBytes(file);
      await runValidation(buf, file.name, null);
    },
    [runValidation],
  );

  const handleSampleClick = useCallback(
    async (sample: SampleDefinition) => {
      setInputError(null);
      setChecking(true);
      try {
        const res = await fetch(sample.url);
        if (!res.ok) {
          throw new Error(`Sample download failed (HTTP ${res.status})`);
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        await runValidation(bytes, sample.fileName, sample.id);
      } catch (err) {
        setChecking(false);
        setInputError(err instanceof Error ? err.message : E.wasmError);
      }
    },
    [runValidation, E.wasmError],
  );

  const report: ErechnungReport | null = useMemo(() => {
    if (!outcome || isWasmErrorEnvelope(outcome.response)) return null;
    return outcome.response;
  }, [outcome]);

  const errorEnvelope: WasmErrorEnvelope | null = useMemo(() => {
    if (!outcome || !isWasmErrorEnvelope(outcome.response)) return null;
    return outcome.response;
  }, [outcome]);

  const formattedJson = useMemo(() => {
    if (!outcome) return '';
    try {
      return JSON.stringify(JSON.parse(outcome.rawJson), null, 2);
    } catch {
      return outcome.rawJson;
    }
  }, [outcome]);

  const visualFacts = useMemo(() => {
    if (!outcome || outcome.inputKind !== 'pdf') return null;
    return extractVisualPdfFacts(
      outcome.visualInspection?.visualText,
      report?.invoice ?? null,
    );
  }, [outcome, report]);

  const handleCopyJson = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      setJsonCopied(true);
      analytics.track({
        event: 'result_copied',
        format: 'json',
        path: canonicalPath,
        locale: copy.locale,
      });
      setTimeout(() => setJsonCopied(false), 1500);
    } catch {
      // Ignore clipboard failures.
    }
  };

  const handleDownloadJson = () => {
    if (!formattedJson || !outcome) return;
    const base = outcome.fileName.replace(/\.[^.]+$/, '');
    const blob = new Blob([formattedJson], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}-erechnung-report.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    analytics.track({
      event: 'result_downloaded',
      format: 'json',
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  const handleNavigateLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(path);
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileChosen(file);
    }
  };

  const sampleLabel = (id: ErechnungSampleId): string => {
    if (id === 'fake-iban') return E.sampleFakeIban;
    if (id === 'valid-zugferd') return E.sampleValidZugferd;
    return E.sampleXrechnung;
  };

  const flags = useMemo(
    () => new Set(report?.tamper_flags ?? []),
    [report],
  );
  const infoItems = report?.info ?? [];
  const hasTamper = flags.size > 0;
  const hasIbanMismatch = flags.has('VISUAL_IBAN_MISMATCH');

  const verdictKind: 'fraud' | 'green' | 'amber' | 'red' | null = useMemo(() => {
    if (!outcome) return null;
    if (errorEnvelope) return 'red';
    if (!report) return null;
    if (report.tamper_flags.length > 0) return 'fraud';
    if (report.ampel === 'green') return 'green';
    if (report.ampel === 'amber') return 'amber';
    return 'red';
  }, [outcome, errorEnvelope, report]);

  const invoice = report?.invoice ?? null;
  const currency = invoice?.currency || 'EUR';
  const fmtMoney = useCallback(
    (cents: number) => formatCurrencyCents(cents, currency, copy.locale),
    [currency, copy.locale],
  );

  const isUbl =
    invoice?.erechnung_format?.toUpperCase().includes('UBL') ?? false;

  // Build dynamic consistency rows strictly for fields present in the XML
  const consistencyRows: ConsistencyRow[] = useMemo(() => {
    if (!report || !invoice || outcome?.inputKind !== 'pdf') return [];

    const checked = report.visual_crosscheck_performed;
    const rows: ConsistencyRow[] = [];

    const xmlIbanLabel = isUbl ? 'XML IBAN (<cbc:ID>)' : E.diffXmlIban;
    const xmlGrossLabel = isUbl
      ? copy.locale === 'de'
        ? 'XML-Brutto (<cbc:PayableAmount>)'
        : 'XML Gross (<cbc:PayableAmount>)'
      : E.diffXmlGross;
    const xmlNetLabel = isUbl
      ? copy.locale === 'de'
        ? 'XML-Netto (<cbc:TaxExclusiveAmount>)'
        : 'XML Net (<cbc:TaxExclusiveAmount>)'
      : E.diffXmlNet;
    const xmlVatLabel = isUbl
      ? copy.locale === 'de'
        ? 'XML-MwSt. (<cbc:TaxAmount>)'
        : 'XML VAT (<cbc:TaxAmount>)'
      : E.diffXmlVat;

    // 1. IBAN
    if (invoice.vendor_iban && invoice.vendor_iban.trim().length > 0) {
      const mismatch = flags.has('VISUAL_IBAN_MISMATCH');
      const visibleIban =
        visualFacts && visualFacts.ibans.length > 0
          ? formatIbanGrouped(visualFacts.ibans[0]!)
          : null;
      rows.push({
        key: 'iban',
        title: xmlIbanLabel,
        pdfValue: visibleIban ?? E.diffNotDetected,
        xmlValue: formatIbanGrouped(invoice.vendor_iban),
        status: mismatch
          ? 'mismatch'
          : checked && visibleIban
            ? 'match'
            : 'neutral',
        pdfTestId: 'diff-pdf-iban',
        xmlTestId: 'diff-xml-iban',
      });
    }

    // 2. Gross Total
    if (invoice.total_gross_cents !== 0) {
      const mismatch = flags.has('VISUAL_GROSS_MISMATCH');
      const visibleGross =
        visualFacts?.matchedGrossCents ??
        visualFacts?.largestAmountCents ??
        null;
      rows.push({
        key: 'gross',
        title: xmlGrossLabel,
        pdfValue:
          visibleGross !== null ? fmtMoney(visibleGross) : E.diffNotDetected,
        xmlValue: fmtMoney(invoice.total_gross_cents),
        status: mismatch
          ? 'mismatch'
          : checked && visualFacts?.matchedGrossCents !== null
            ? 'match'
            : checked
              ? 'match'
              : 'neutral',
        pdfTestId: 'diff-pdf-gross',
        xmlTestId: 'diff-xml-gross',
      });
    }

    // 3. Net Total
    if (invoice.total_net_cents !== 0) {
      const mismatch = flags.has('VISUAL_NET_MISMATCH');
      const matchedNet = visualFacts?.matchedNetCents ?? null;
      rows.push({
        key: 'net',
        title: xmlNetLabel,
        pdfValue:
          matchedNet !== null ? fmtMoney(matchedNet) : E.diffNotDetected,
        xmlValue: fmtMoney(invoice.total_net_cents),
        status: mismatch
          ? 'mismatch'
          : checked && matchedNet !== null
            ? 'match'
            : checked
              ? 'match'
              : 'neutral',
        pdfTestId: 'diff-pdf-net',
        xmlTestId: 'diff-xml-net',
      });
    }

    // 4. VAT Total
    if (invoice.total_vat_cents !== 0) {
      const mismatch = flags.has('VISUAL_VAT_MISMATCH');
      const matchedVat = visualFacts?.matchedVatCents ?? null;
      rows.push({
        key: 'vat',
        title: xmlVatLabel,
        pdfValue:
          matchedVat !== null ? fmtMoney(matchedVat) : E.diffNotDetected,
        xmlValue: fmtMoney(invoice.total_vat_cents),
        status: mismatch
          ? 'mismatch'
          : checked && matchedVat !== null
            ? 'match'
            : checked
              ? 'match'
              : 'neutral',
        pdfTestId: 'diff-pdf-vat',
        xmlTestId: 'diff-xml-vat',
      });
    }

    // 5. Currency
    if (invoice.currency && invoice.currency.trim().length > 0) {
      const mismatch = flags.has('VISUAL_CURRENCY_MISMATCH');
      const domCurr = visualFacts?.dominantCurrency ?? null;
      rows.push({
        key: 'currency',
        title: E.diffXmlCurrency,
        pdfValue: domCurr ?? E.diffNotDetected,
        xmlValue: invoice.currency.toUpperCase(),
        status: mismatch
          ? 'mismatch'
          : checked && domCurr
            ? 'match'
            : 'neutral',
        pdfTestId: 'diff-pdf-currency',
        xmlTestId: 'diff-xml-currency',
      });
    }

    // 6. Invoice Number (BT-1)
    if (invoice.invoice_number && invoice.invoice_number.trim().length > 0) {
      const mismatch = flags.has('VISUAL_INVOICE_NUMBER_MISMATCH');
      const found = visualFacts?.invoiceNumberFound ?? false;
      rows.push({
        key: 'invoice_number',
        title: E.diffXmlInvoiceNumber,
        pdfValue: mismatch
          ? E.diffNotDetected
          : found || checked
            ? invoice.invoice_number
            : E.diffNotDetected,
        xmlValue: invoice.invoice_number,
        status: mismatch ? 'mismatch' : checked ? 'match' : 'neutral',
        pdfTestId: 'diff-pdf-invoice-number',
        xmlTestId: 'diff-xml-invoice-number',
      });
    }

    // 7. Issue Date (BT-2)
    if (invoice.issue_date && invoice.issue_date.trim().length > 0) {
      const mismatch = flags.has('VISUAL_DATE_MISMATCH');
      const matchedDate = visualFacts?.matchedIssueDate ?? null;
      const fallbackDate = visualFacts?.visibleDates[0] ?? null;
      rows.push({
        key: 'issue_date',
        title: E.diffXmlDate,
        pdfValue: mismatch
          ? fallbackDate ?? E.diffNotDetected
          : matchedDate ?? (checked ? invoice.issue_date : fallbackDate ?? E.diffNotDetected),
        xmlValue: invoice.issue_date,
        status: mismatch ? 'mismatch' : checked ? 'match' : 'neutral',
        pdfTestId: 'diff-pdf-date',
        xmlTestId: 'diff-xml-date',
      });
    }

    // 8. VAT ID (BT-31)
    if (invoice.vendor_ust_id && invoice.vendor_ust_id.trim().length > 0) {
      const mismatch = flags.has('VISUAL_UST_ID_MISMATCH');
      const matchedUst = visualFacts?.matchedUstId ?? null;
      const fallbackUst = visualFacts?.visibleUstIds[0] ?? null;
      rows.push({
        key: 'ust_id',
        title: E.diffXmlUstId,
        pdfValue: mismatch
          ? fallbackUst ?? E.diffNotDetected
          : matchedUst ?? (checked ? invoice.vendor_ust_id : fallbackUst ?? E.diffNotDetected),
        xmlValue: invoice.vendor_ust_id,
        status: mismatch ? 'mismatch' : checked ? 'match' : 'neutral',
        pdfTestId: 'diff-pdf-ust-id',
        xmlTestId: 'diff-xml-ust-id',
      });
    }

    return rows;
  }, [report, invoice, outcome?.inputKind, flags, visualFacts, isUbl, copy.locale, E, fmtMoney]);

  return (
    <div
      className="erechnung-stage"
      data-testid="erechnung-page"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className="wrap-wide">
        {/* Hidden shared file picker */}
        <input
          ref={fileInputRef}
          type="file"
          className="sr-only-input"
          accept=".pdf,.xml,application/pdf,application/xml,text/xml"
          data-testid="erechnung-file-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handleFileChosen(file);
          }}
        />

        {/* Editorial Header Band */}
        <section className="erechnung-header">
          <div className="erechnung-header-top">
            <div>
              <div className="kicker brand-case">
                <span className="kicker-sq" aria-hidden="true" />
                <span>{E.kicker}</span>
              </div>
              <h1 className="erechnung-title">{E.title}</h1>
              <p className="erechnung-subtitle">{E.subtitle}</p>
              <p className="erechnung-bmf-note" data-testid="erechnung-bmf-citation">
                {E.bmfCitation}
              </p>
            </div>
          </div>

          <div className="erechnung-badge-bar">
            <span className="mono-chip" data-testid="erechnung-privacy-badge">
              <span>{E.privacyBadge}</span>
            </span>
            <span
              className={`mono-chip erechnung-engine-chip status-${wasmStatus}`}
              data-testid="erechnung-wasm-status"
            >
              <span
                className={`engine-dot status-${wasmStatus}`}
                aria-hidden="true"
              />
              <span>
                {wasmStatus === 'ready'
                  ? E.wasmReady
                  : wasmStatus === 'error'
                    ? E.wasmError
                    : E.wasmLoading}
              </span>
            </span>
          </div>
        </section>

        {/* 1-Click Synthetic Sample Bar + Downloadable ERP Test File CTA */}
        <section
          className="sample-bar"
          aria-label={E.samplesLabel}
          data-testid="erechnung-sample-bar"
        >
          <div className="sample-bar-row">
            <span className="sample-bar-label">{E.samplesLabel}</span>
            <div className="sample-bar-buttons">
              {SAMPLES.map((sample) => {
                const isActive = outcome?.sampleId === sample.id;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={checking}
                    data-testid={sample.testId}
                    className={`sample-btn tone-${sample.tone}${isActive ? ' active' : ''}`}
                    onClick={() => void handleSampleClick(sample)}
                  >
                    <span
                      className={`sample-dot tone-${sample.tone}`}
                      aria-hidden="true"
                    />
                    <span>{sampleLabel(sample.id)}</span>
                  </button>
                );
              })}

              <a
                href={FAKE_IBAN_SAMPLE_URL}
                download={FAKE_IBAN_DOWNLOAD_NAME}
                className="sample-download-btn"
                data-testid="download-erp-sample-bar"
                onClick={trackSampleDownload}
              >
                <span aria-hidden="true">&darr;</span>
                <span>{E.downloadSampleBtn}</span>
              </a>
            </div>
          </div>

          <p className="sample-bar-hint">{E.downloadSampleHint}</p>
        </section>

        {/* Error strip (WASM init failure or unsupported input) */}
        {(wasmErrorMsg || inputError) && (
          <div
            className="inline-error"
            role="alert"
            data-testid="erechnung-input-error"
          >
            {inputError ?? wasmErrorMsg}
          </div>
        )}

        {/* Dropzone (full size before first check, compact utility bar after check) */}
        {!outcome ? (
          <div
            className={`upload-card erechnung-dropzone${dragOver ? ' drag-over' : ''}`}
            data-testid="erechnung-dropzone"
          >
            <div className="upload-title">{E.dropTitle}</div>
            <div className="upload-sub">{E.dropSub}</div>
            <div className="upload-btns">
              <button
                type="button"
                className="btn btn-primary"
                disabled={checking}
                onClick={() => fileInputRef.current?.click()}
              >
                {checking ? E.checkingStatus : E.chooseFileBtn}
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`erechnung-file-bar${dragOver ? ' drag-over' : ''}`}
            data-testid="erechnung-file-bar"
          >
            <div className="erechnung-file-meta">
              <span className="erechnung-file-kind mono">
                {outcome.inputKind.toUpperCase()}
              </span>
              <span className="erechnung-file-name mono">{outcome.fileName}</span>
              <span className="erechnung-file-size mono">
                {formatFileSize(outcome.fileSizeBytes, copy.locale)}
              </span>
              {checking && (
                <span className="erechnung-checking-pill mono">
                  {E.checkingStatus}
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={checking}
              onClick={() => fileInputRef.current?.click()}
            >
              {E.anotherFileBtn}
            </button>
          </div>
        )}

        {/* RESULT VIEW */}
        {outcome && verdictKind && (
          <div className="erechnung-results" data-testid="erechnung-results">
            {/* 1. Big Semantic Verdict Banner */}
            <section
              className={`verdict-banner verdict-${verdictKind}`}
              role="status"
              data-testid="erechnung-verdict"
              data-verdict={verdictKind}
            >
              <div className="verdict-top">
                <div className="verdict-title-group">
                  <span
                    className={`verdict-indicator verdict-${verdictKind}`}
                    aria-hidden="true"
                  />
                  <h2 className="verdict-title">
                    {verdictKind === 'fraud'
                      ? E.verdictFraudTitle
                      : verdictKind === 'green'
                        ? E.verdictGreenTitle
                        : verdictKind === 'amber'
                          ? E.verdictAmberTitle
                          : E.verdictRedTitle}
                  </h2>
                </div>
                <span
                  className="verdict-timing mono"
                  data-testid="erechnung-timing-badge"
                >
                  {E.timingBadge(formatMs(outcome.elapsedMs, copy.locale))}
                </span>
              </div>

              <p className="verdict-lead">
                {verdictKind === 'fraud'
                  ? hasIbanMismatch
                    ? E.verdictFraudIbanLead
                    : E.verdictFraudGenericLead
                  : verdictKind === 'green'
                    ? outcome.inputKind === 'pdf'
                      ? E.verdictGreenHybridLead
                      : E.verdictGreenXmlLead
                    : verdictKind === 'amber'
                      ? E.verdictAmberLead
                      : errorEnvelope
                        ? formatErrorDetail(errorEnvelope.error, copy).summary
                        : E.verdictRedLead}
              </p>

              {/* Tamper flag chips + Downloadable ERP Test CTA on Mismatch Alert */}
              {hasTamper && report && (
                <>
                  <div
                    className="verdict-flags"
                    data-testid="erechnung-tamper-flags"
                  >
                    {report.tamper_flags.map((flag) => (
                      <span key={flag} className="tamper-flag-chip mono">
                        {flag}
                      </span>
                    ))}
                  </div>

                  <div
                    className="erp-download-callout"
                    data-testid="erp-download-callout"
                  >
                    <p className="erp-download-callout-text">
                      {E.downloadSampleHint}
                    </p>
                    <a
                      href={FAKE_IBAN_SAMPLE_URL}
                      download={FAKE_IBAN_DOWNLOAD_NAME}
                      className="btn btn-sm"
                      data-testid="download-erp-sample-alert"
                      onClick={trackSampleDownload}
                    >
                      &darr; {E.downloadSampleBtn}
                    </a>
                  </div>
                </>
              )}

              {/* Hard error code detail + NoEmbeddedXmlFound -> /ocr handoff CTA */}
              {errorEnvelope && (
                <div className="verdict-error-detail">
                  <span className="error-code-chip mono">
                    {errorEnvelope.error.error_code}
                  </span>
                  {formatErrorDetail(errorEnvelope.error, copy).detail && (
                    <span className="error-detail-text mono">
                      {formatErrorDetail(errorEnvelope.error, copy).detail}
                    </span>
                  )}
                </div>
              )}

              {errorEnvelope?.error.error_code === 'NoEmbeddedXmlFound' && (
                <div
                  className="ocr-handoff-box"
                  data-testid="erechnung-ocr-handoff"
                >
                  <div className="ocr-handoff-copy">
                    <strong className="ocr-handoff-title">{E.noXmlTitle}</strong>
                    <p className="ocr-handoff-body">{E.noXmlBody}</p>
                  </div>
                  <a
                    className="btn btn-primary"
                    href={ocrPath}
                    onClick={(e) => handleNavigateLink(e, ocrPath)}
                  >
                    {E.noXmlCta} &rarr;
                  </a>
                </div>
              )}
            </section>

            {/* 2. Side-by-Side XML-vs-PDF Consistency Diff Card (hybrid PDFs) */}
            {report && invoice && outcome.inputKind === 'pdf' && (
              <section
                className={`diff-card${hasTamper ? ' diff-card-alert' : ''}`}
                data-testid="erechnung-diff-card"
              >
                <div className="diff-card-head">
                  <div>
                    <h2 className="diff-card-title">{E.diffTitle}</h2>
                    <p className="diff-card-sub">{E.diffSubtitle}</p>
                  </div>
                  <div className="diff-head-chips">
                    {report.attachment_name && (
                      <span className="mono-chip">
                        {E.diffXmlAttachment}: {report.attachment_name}
                      </span>
                    )}
                    <span className="mono-chip">
                      {formatErechnungFormatLabel(invoice.erechnung_format)} ·{' '}
                      {invoice.erechnung_profile}
                    </span>
                  </div>
                </div>

                <div className="diff-grid">
                  {/* Left Column: Full Unclipped Rendered PDF Page 1 */}
                  <div className="diff-col diff-col-pdf">
                    <div className="diff-col-head">
                      <div>
                        <h3 className="diff-col-title">{E.diffPdfHeading}</h3>
                        <span className="diff-col-sub">{E.diffPdfSub}</span>
                      </div>
                      {outcome.visualInspection && (
                        <span className="mono-chip">
                          {E.diffPageCount(outcome.visualInspection.pageCount)}
                        </span>
                      )}
                    </div>

                    <div className="erechnung-canvas-frame">
                      {outcome.visualInspection?.previewCanvas ? (
                        <canvas
                          ref={canvasRef}
                          className="erechnung-pdf-canvas"
                          data-testid="erechnung-pdf-canvas"
                          aria-label={outcome.fileName}
                        />
                      ) : (
                        <div className="erechnung-canvas-fallback">
                          {E.diffCanvasUnavailable}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Expanded Field-by-Field PDF-vs-XML Consistency Matrix */}
                  <div className="diff-col diff-col-xml">
                    <div className="diff-col-head">
                      <div>
                        <h3 className="diff-col-title">{E.diffXmlHeading}</h3>
                        <span className="diff-col-sub">{E.diffXmlSub}</span>
                      </div>
                      <span
                        className={`diff-badge ${report.ok ? 'ok' : 'fail'}`}
                      >
                        {E.diffEn16931Status}:{' '}
                        {report.ok ? E.diffEn16931Valid : E.diffEn16931Invalid}
                      </span>
                    </div>

                    <div
                      className="diff-matrix"
                      data-testid="erechnung-consistency-matrix"
                    >
                      {consistencyRows.map((row) => (
                        <div
                          key={row.key}
                          className={`diff-pair${row.status === 'mismatch' ? ' diff-pair-mismatch' : row.status === 'match' ? ' diff-pair-match' : ''}`}
                          data-testid={`diff-row-${row.key}`}
                          data-status={row.status}
                        >
                          <div className="diff-pair-head">
                            <span className="diff-row-label">{row.title}</span>
                            {row.status === 'mismatch' ? (
                              <span className="diff-badge fail">
                                {E.diffMismatchBadge}
                              </span>
                            ) : row.status === 'match' ? (
                              <span className="diff-badge ok">
                                {E.diffMatchBadge}
                              </span>
                            ) : null}
                          </div>

                          <div className="diff-pair-values">
                            <div
                              className="diff-pair-cell"
                              data-testid={row.pdfTestId}
                            >
                              <span className="diff-cell-tag mono">PDF</span>
                              <span className="diff-cell-val mono">
                                {row.pdfValue}
                              </span>
                            </div>
                            <div
                              className="diff-pair-cell"
                              data-testid={row.xmlTestId}
                            >
                              <span className="diff-cell-tag mono">XML</span>
                              <span className="diff-cell-val mono">
                                {row.xmlValue}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Visual alerts, EN 16931 errors/warnings, and calm neutral info notices */}
                    {(report.visual_warnings.length > 0 ||
                      report.errors.length > 0 ||
                      report.warnings.length > 0 ||
                      infoItems.length > 0) && (
                      <div className="findings-stack">
                        {report.visual_warnings.length > 0 && (
                          <div className="findings-box tone-danger">
                            <div className="findings-box-title">
                              {E.visualWarningsHeading}
                            </div>
                            <ul className="findings-list">
                              {report.visual_warnings.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {report.errors.length > 0 && (
                          <div className="findings-box tone-danger">
                            <div className="findings-box-title">
                              {E.errorsHeading}
                            </div>
                            <ul className="findings-list">
                              {report.errors.map((err, i) => (
                                <li key={i}>{err}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {report.warnings.length > 0 && (
                          <div className="findings-box tone-warning">
                            <div className="findings-box-title">
                              {E.warningsHeading}
                            </div>
                            <ul className="findings-list">
                              {report.warnings.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {infoItems.length > 0 && (
                          <div
                            className="findings-box tone-info"
                            data-testid="erechnung-info-box"
                          >
                            <div className="findings-box-title">
                              {E.infoHeading}
                            </div>
                            <ul className="findings-list">
                              {infoItems.map((note, i) => (
                                <li key={i}>{note}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Standalone XML findings & calm neutral info notices */}
            {report &&
              outcome.inputKind === 'xml' &&
              (report.errors.length > 0 ||
                report.warnings.length > 0 ||
                infoItems.length > 0) && (
                <section className="findings-stack">
                  {report.errors.length > 0 && (
                    <div className="findings-box tone-danger">
                      <div className="findings-box-title">{E.errorsHeading}</div>
                      <ul className="findings-list">
                        {report.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {report.warnings.length > 0 && (
                    <div className="findings-box tone-warning">
                      <div className="findings-box-title">
                        {E.warningsHeading}
                      </div>
                      <ul className="findings-list">
                        {report.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {infoItems.length > 0 && (
                    <div
                      className="findings-box tone-info"
                      data-testid="erechnung-info-box"
                    >
                      <div className="findings-box-title">{E.infoHeading}</div>
                      <ul className="findings-list">
                        {infoItems.map((note, i) => (
                          <li key={i}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

            {/* 3. Structured Accounting Breakdown */}
            {report && invoice && (
              <section
                className="breakdown-card"
                data-testid="erechnung-breakdown"
              >
                <div className="breakdown-head">
                  <div className="breakdown-title-row">
                    <h2 className="breakdown-title">{E.breakdownTitle}</h2>
                    <span className="doc-type-badge">
                      {invoice.is_credit_note
                        ? E.creditNoteBadge
                        : `${formatErechnungFormatLabel(invoice.erechnung_format)} · ${invoice.erechnung_profile}`}
                    </span>
                  </div>
                  <span className="summary-hint">{copy.clickToCopyHint}</span>
                </div>

                {/* Totals strip */}
                <div className="summary-totals-grid">
                  <CopyableMetaField
                    label={L.netTotal}
                    value={fmtMoney(invoice.total_net_cents)}
                    copiedLabel={copy.copiedBtn}
                    mono
                  />
                  <CopyableMetaField
                    label={L.vatTotal}
                    value={fmtMoney(invoice.total_vat_cents)}
                    copiedLabel={copy.copiedBtn}
                    mono
                  />
                  <CopyableMetaField
                    label={L.grossTotal}
                    value={fmtMoney(invoice.total_gross_cents)}
                    copiedLabel={copy.copiedBtn}
                    mono
                    highlight
                  />
                </div>

                {/* Key metadata grid */}
                <div className="summary-meta-grid">
                  {invoice.vendor_name && (
                    <CopyableMetaField
                      label={L.issuer}
                      value={
                        invoice.vendor_address
                          ? `${invoice.vendor_name}, ${invoice.vendor_address}`
                          : invoice.vendor_name
                      }
                      copyText={invoice.vendor_name}
                      copiedLabel={copy.copiedBtn}
                    />
                  )}
                  {invoice.customer_name && (
                    <CopyableMetaField
                      label={L.customer}
                      value={
                        invoice.customer_address
                          ? `${invoice.customer_name}, ${invoice.customer_address}`
                          : invoice.customer_name
                      }
                      copyText={invoice.customer_name}
                      copiedLabel={copy.copiedBtn}
                    />
                  )}
                  {invoice.invoice_number && (
                    <CopyableMetaField
                      label={L.invoiceNumber}
                      value={invoice.invoice_number}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.issue_date && (
                    <CopyableMetaField
                      label={L.date}
                      value={invoice.issue_date}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.due_date && (
                    <CopyableMetaField
                      label={E.metaDueDate}
                      value={invoice.due_date}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.service_period && (
                    <CopyableMetaField
                      label={L.servicePeriod}
                      value={invoice.service_period}
                      copiedLabel={copy.copiedBtn}
                    />
                  )}
                  {invoice.vendor_ust_id && (
                    <CopyableMetaField
                      label={L.taxId}
                      value={invoice.vendor_ust_id}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.vendor_steuernummer && (
                    <CopyableMetaField
                      label={L.taxNumber}
                      value={invoice.vendor_steuernummer}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.buyer_reference && (
                    <CopyableMetaField
                      label={E.metaBuyerRef}
                      value={invoice.buyer_reference}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  {invoice.vendor_iban && (
                    <CopyableMetaField
                      label={L.iban}
                      value={formatIbanGrouped(invoice.vendor_iban)}
                      copyText={invoice.vendor_iban
                        .replace(/\s+/g, '')
                        .toUpperCase()}
                      copiedLabel={copy.copiedBtn}
                      badge={
                        hasIbanMismatch
                          ? E.tamperIbanBadge
                          : validateIban(invoice.vendor_iban)
                            ? L.ibanValid
                            : L.ibanInvalid
                      }
                      badgeTone={
                        hasIbanMismatch
                          ? 'fail'
                          : validateIban(invoice.vendor_iban)
                            ? 'ok'
                            : 'fail'
                      }
                      mono
                    />
                  )}
                  {invoice.vendor_bic && (
                    <CopyableMetaField
                      label={L.bic}
                      value={invoice.vendor_bic}
                      copiedLabel={copy.copiedBtn}
                      mono
                    />
                  )}
                  <CopyableMetaField
                    label={E.metaFormat}
                    value={`${formatErechnungFormatLabel(invoice.erechnung_format)} · ${invoice.erechnung_profile}`}
                    copiedLabel={copy.copiedBtn}
                    mono
                  />
                  {invoice.reverse_charge && (
                    <CopyableMetaField
                      label={L.reverseCharge}
                      value={L.reverseChargeYes}
                      copiedLabel={copy.copiedBtn}
                    />
                  )}
                </div>

                {/* VAT Breakdown Table */}
                {invoice.vat_breakdown.length > 0 && (
                  <div className="summary-block">
                    <div className="summary-block-title">{L.vatBreakdown}</div>
                    <div className="summary-table-wrap">
                      <table className="summary-table">
                        <thead>
                          <tr>
                            <th>{L.colVat}</th>
                            <th className="num">{L.netTotal}</th>
                            <th className="num">{L.vatTotal}</th>
                            <th className="num">{L.grossTotal}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoice.vat_breakdown.map((row, idx) => (
                            <tr key={idx}>
                              <td className="mono">
                                {row.rate_pct} %
                                {row.category_code ? ` (${row.category_code})` : ''}
                              </td>
                              <td className="num mono">
                                {fmtMoney(row.net_cents)}
                              </td>
                              <td className="num mono">
                                {fmtMoney(row.vat_cents)}
                              </td>
                              <td className="num mono">
                                {fmtMoney(row.gross_cents)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Line Items Table */}
                {invoice.line_items.length > 0 && (
                  <div className="summary-block">
                    <div className="summary-block-title">{L.lineItems}</div>
                    <div className="summary-table-wrap">
                      <table className="summary-table">
                        <thead>
                          <tr>
                            <th>{L.colPos}</th>
                            <th>{L.colDesc}</th>
                            <th className="num">{L.colQty}</th>
                            <th className="num">{L.colUnitPrice}</th>
                            <th className="num">{L.colVat}</th>
                            <th className="num">{L.colAmount}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoice.line_items.map((item, idx) => (
                            <tr key={`${item.position}-${idx}`}>
                              <td className="mono">{item.position}</td>
                              <td>{item.description}</td>
                              <td className="num mono">
                                {item.quantity} {item.unit}
                              </td>
                              <td className="num mono">
                                {fmtMoney(item.unit_price_cents)}
                              </td>
                              <td className="num mono">
                                {item.vat_rate_pct} %
                              </td>
                              <td className="num mono">
                                {fmtMoney(item.net_cents)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 4. Expandable Raw JSON Viewer + 1-click Copy JSON */}
            <section
              className="raw-json-card"
              data-testid="erechnung-json-viewer"
            >
              <div className="raw-json-bar">
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-expanded={jsonExpanded}
                  onClick={() => setJsonExpanded((prev) => !prev)}
                >
                  {jsonExpanded ? E.rawJsonToggleHide : E.rawJsonToggleShow}
                </button>

                <div className="raw-json-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleCopyJson()}
                  >
                    {jsonCopied ? E.copiedJsonBtn : E.copyJsonBtn}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleDownloadJson}
                  >
                    {E.downloadJsonBtn}
                  </button>
                </div>
              </div>

              {jsonExpanded && (
                <div className="raw-json-body">
                  <JsonHighlighter text={formattedJson} />
                </div>
              )}
            </section>
          </div>
        )}

        {/* Scope & BMF Legal Precision Note */}
        <section
          className="scope-card"
          aria-labelledby="erechnung-scope-title"
          data-testid="erechnung-scope-card"
        >
          <h2 id="erechnung-scope-title" className="scope-card-title">
            {E.scopeTitle}
          </h2>
          <ul className="scope-card-list">
            <li>{E.scopeRulesNote}</li>
            <li>{E.scopeLimitsNote}</li>
            <li>{E.scopeConstructionNote}</li>
          </ul>
        </section>

        {/* Dual-License & Ecosystem Footer Card */}
        <section
          className="license-card"
          aria-labelledby="erechnung-license-title"
          data-testid="erechnung-license-card"
        >
          <div className="license-head">
            <div className="kicker">
              <span className="kicker-sq" aria-hidden="true" />
              <span>{E.licenseKicker}</span>
            </div>
            <h2 id="erechnung-license-title" className="license-title">
              {E.licenseTitle}
            </h2>
          </div>

          <div className="license-grid">
            <div className="license-col">
              <h3 className="license-col-title">{E.licenseUiLabel}</h3>
              <p className="license-col-body">{E.licenseUiBody}</p>
              <a
                className="license-link"
                href={copy.githubDemoUrl}
                rel="noopener noreferrer"
                onClick={() => trackOutbound('github-demo')}
              >
                {E.licenseGithubDemoCta} &rarr;
              </a>
            </div>

            <div className="license-col">
              <h3 className="license-col-title">{E.licenseEngineLabel}</h3>
              <p className="license-col-body">{E.licenseEngineBody}</p>
              <a
                className="license-link"
                href={copy.githubErechnungUrl}
                rel="noopener noreferrer"
                onClick={() => trackOutbound('github-erechnung')}
              >
                {E.licenseGithubEngineCta} &rarr;
              </a>
            </div>

            <div className="license-col">
              <h3 className="license-col-title">{E.licenseOemLabel}</h3>
              <p className="license-col-body">{E.licenseOemBody}</p>
              <div className="license-link-row">
                <a
                  className="license-link"
                  href={copy.oemUrl}
                  rel="noopener noreferrer"
                  onClick={() => trackOutbound('oem-sdk')}
                >
                  {E.licenseOemCta} &rarr;
                </a>
                <a
                  className="license-link"
                  href={copy.supportUrl}
                  rel="noopener noreferrer"
                  onClick={() => trackOutbound('support')}
                >
                  {E.licenseSupportCta} &rarr;
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
