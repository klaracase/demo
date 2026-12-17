/**
 * Pure-Rust WebAssembly runtime wrapper for `klaracase-erechnung`.
 *
 * Loads the self-hosted wasm-bindgen ES module from `/erechnung-wasm/` under strict
 * CSP (`script-src 'self' 'wasm-unsafe-eval'`), runs 100% locally in browser RAM,
 * and exposes typed validation helpers with sub-millisecond timing metrics.
 */

export type Ampel = 'green' | 'amber' | 'red';

export interface VatBreakdownRow {
  rate_pct: number;
  category_code: string | null;
  net_cents: number;
  vat_cents: number;
  gross_cents: number;
}

export interface ErechnungLineItem {
  position: number;
  description: string;
  quantity: number;
  unit: string;
  unit_price_cents: number;
  vat_rate_pct: number;
  net_cents: number;
}

export interface ErechnungInvoice {
  doc_type: string;
  invoice_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  service_period: string | null;
  buyer_reference: string | null;
  currency: string;
  vendor_name: string | null;
  vendor_address: string | null;
  vendor_ust_id: string | null;
  vendor_steuernummer: string | null;
  vendor_iban: string | null;
  vendor_bic: string | null;
  customer_name: string | null;
  customer_address: string | null;
  reverse_charge: boolean;
  is_credit_note: boolean;
  type_code: string;
  line_items: ErechnungLineItem[];
  vat_breakdown: VatBreakdownRow[];
  total_net_cents: number;
  total_vat_cents: number;
  total_gross_cents: number;
  erechnung_format: string;
  erechnung_profile: string;
  _source: string;
}

export interface ErechnungReport {
  ok: boolean;
  ampel: Ampel;
  invoice: ErechnungInvoice;
  errors: string[];
  warnings: string[];
  info?: string[];
  visual_warnings: string[];
  tamper_flags: string[];
  attachment_name: string | null;
  visual_crosscheck_performed: boolean;
}

export interface WasmPayloadTooLargeDetails {
  actual_bytes?: number;
  max_bytes?: number;
}

export interface WasmErrorDetail {
  error_code: string;
  message?: string | WasmPayloadTooLargeDetails;
}

export interface WasmErrorEnvelope {
  ok: false;
  ampel: 'red';
  error: WasmErrorDetail;
}

export type WasmValidationResponse = ErechnungReport | WasmErrorEnvelope;

export interface ErechnungValidationResult {
  response: WasmValidationResponse;
  rawJson: string;
  elapsedMs: number;
}

export interface ErechnungRuntime {
  isReady(): boolean;
  ensureReady(): Promise<void>;
  validateXml(xmlBytes: Uint8Array): Promise<ErechnungValidationResult>;
  validateHybridPdf(
    pdfBytes: Uint8Array,
    visualText?: string | null,
  ): Promise<ErechnungValidationResult>;
  checkIbanMod97(iban: string): Promise<boolean>;
}

interface WasmBindings {
  default: (
    moduleOrPath?:
      | {
          module_or_path:
            | string
            | URL
            | Request
            | Response
            | BufferSource
            | WebAssembly.Module;
        }
      | string
      | URL
      | Request
      | Response
      | BufferSource
      | WebAssembly.Module,
  ) => Promise<unknown>;
  validate_xml_json: (xmlBytes: Uint8Array) => string;
  validate_hybrid_pdf_json: (pdfBytes: Uint8Array, visualText?: string | null) => string;
  check_iban_mod97: (iban: string) => boolean;
}

export const ERECHNUNG_WASM_JS_URL = '/erechnung-wasm/klaracase_erechnung.js';
export const ERECHNUNG_WASM_BG_URL = '/erechnung-wasm/klaracase_erechnung_bg.wasm';

export function isWasmErrorEnvelope(
  res: WasmValidationResponse,
): res is WasmErrorEnvelope {
  return 'error' in res && !('invoice' in res);
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // Allow minor leading whitespace before %PDF-
  const limit = Math.min(bytes.length - 4, 16);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46
    ) {
      return true;
    }
  }
  return false;
}

export function isLikelyXmlBytes(bytes: Uint8Array, fileName = ''): boolean {
  if (fileName.toLowerCase().endsWith('.xml')) return true;
  if (bytes.length === 0) return false;
  // Skip UTF-8 BOM and whitespace
  let i = 0;
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    i = 3;
  }
  while (
    i < bytes.length &&
    i < 64 &&
    (bytes[i] === 0x20 ||
      bytes[i] === 0x09 ||
      bytes[i] === 0x0a ||
      bytes[i] === 0x0d)
  ) {
    i++;
  }
  return bytes[i] === 0x3c; // '<'
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function parseWasmResponse(rawJson: string): WasmValidationResponse {
  try {
    return JSON.parse(rawJson) as WasmValidationResponse;
  } catch (err) {
    return {
      ok: false,
      ampel: 'red',
      error: {
        error_code: 'SerializationError',
        message: err instanceof Error ? err.message : 'Invalid JSON from WASM',
      },
    };
  }
}

export interface CreateWasmErechnungRuntimeOptions {
  jsUrl?: string;
  wasmUrl?: string;
  importBindings?: (jsUrl: string) => Promise<WasmBindings>;
}

export function createWasmErechnungRuntime(
  options: CreateWasmErechnungRuntimeOptions = {},
): ErechnungRuntime {
  const jsUrl = options.jsUrl ?? ERECHNUNG_WASM_JS_URL;
  const wasmUrl = options.wasmUrl ?? ERECHNUNG_WASM_BG_URL;
  const importBindings =
    options.importBindings ??
    (async (url: string) => (await import(/* @vite-ignore */ url)) as WasmBindings);

  let bindings: WasmBindings | null = null;
  let loadPromise: Promise<WasmBindings> | null = null;

  const ensureBindings = async (): Promise<WasmBindings> => {
    if (bindings) return bindings;
    if (!loadPromise) {
      loadPromise = (async () => {
        const mod = await importBindings(jsUrl);
        await mod.default({ module_or_path: wasmUrl });
        bindings = mod;
        return mod;
      })().catch((err) => {
        loadPromise = null;
        throw err;
      });
    }
    return loadPromise;
  };

  return {
    isReady() {
      return bindings !== null;
    },

    async ensureReady() {
      await ensureBindings();
    },

    async validateXml(xmlBytes: Uint8Array): Promise<ErechnungValidationResult> {
      const mod = await ensureBindings();
      const start = nowMs();
      const rawJson = mod.validate_xml_json(xmlBytes);
      const elapsedMs = Math.max(0.1, nowMs() - start);
      return {
        response: parseWasmResponse(rawJson),
        rawJson,
        elapsedMs,
      };
    },

    async validateHybridPdf(
      pdfBytes: Uint8Array,
      visualText?: string | null,
    ): Promise<ErechnungValidationResult> {
      const mod = await ensureBindings();
      const normalizedVisual =
        visualText && visualText.trim().length > 0 ? visualText : null;
      const start = nowMs();
      const rawJson = mod.validate_hybrid_pdf_json(pdfBytes, normalizedVisual);
      const elapsedMs = Math.max(0.1, nowMs() - start);
      return {
        response: parseWasmResponse(rawJson),
        rawJson,
        elapsedMs,
      };
    },

    async checkIbanMod97(iban: string): Promise<boolean> {
      const mod = await ensureBindings();
      return mod.check_iban_mod97(iban);
    },
  };
}
