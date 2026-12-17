/**
 * Strict first-party Matomo event relay for demo.klaracase.de (ADR-075 / ADR-079 posture).
 *
 * - Accepts ONLY a strict allowlist of content-free funnel events and enum fields.
 * - Rejects unknown events and unknown/extra keys with 400 (never accepts filenames,
 *   document text, OCR JSON, amounts, or raw IPs).
 * - Never forwards user IP, cookies, visitor IDs, or any brand name in the outbound User-Agent.
 */

export const NEUTRAL_MATOMO_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const ANALYTICS_MAX_BODY_BYTES = 2048;

const ALLOWED_PATHS = new Set([
  '/',
  '/en',
  '/ocr',
  '/en/ocr',
  '/erechnung',
  '/en/erechnung',
]);
const ALLOWED_LOCALES = new Set(['de', 'en']);
const ALLOWED_MODES = new Set(['json', 'markdown']);
const ALLOWED_FILE_KINDS = new Set(['image', 'pdf']);
const ALLOWED_DOC_TYPES = new Set([
  'rechnung',
  'kassenbon',
  'kontoauszug',
  'lohnabrechnung',
  'other',
  'unknown',
]);
const ALLOWED_RUNTIMES = new Set(['webgpu', 'wasm-mt', 'wasm-st']);
const ALLOWED_DURATION_BUCKETS = new Set(['<10s', '10-30s', '30-60s', '>60s']);
const ALLOWED_FAIL_REASONS = new Set([
  'aborted',
  'model_load_failed',
  'oom',
  'unsupported_file',
  'inference_error',
  'storage_error',
  'unknown',
]);
const ALLOWED_FORMATS = new Set(['summary', 'json', 'markdown']);
const ALLOWED_TARGETS = new Set([
  'oem-sdk',
  'huggingface',
  'klaracase',
  'github-erechnung',
  'github-demo',
  'support',
]);
const ALLOWED_ERECHNUNG_INPUT_KINDS = new Set(['pdf', 'xml']);
const ALLOWED_ERECHNUNG_SOURCES = new Set(['sample', 'upload']);
const ALLOWED_ERECHNUNG_AMPELS = new Set(['green', 'amber', 'red']);
const ALLOWED_ERECHNUNG_TAMPERS = new Set(['none', 'detected']);
const ALLOWED_SAMPLE_IDS = new Set([
  'fake-iban',
  'valid-zugferd',
  'xrechnung-ubl',
]);

const SIMPLE_EVENTS = new Set([
  'demo_report_opened',
  'model_download_started',
  'model_download_paused',
  'model_download_resumed',
  'model_download_completed',
  'model_deleted',
  'pwa_install_clicked',
  'pwa_installed',
]);

function checkAllowedKeys(obj, allowedKeys) {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      return false;
    }
  }
  return true;
}

/**
 * Validates an incoming analytics event JSON object against the strict allowlist.
 * Returns `{ ok: true, value }` or `{ ok: false, error }`.
 */
export function validateAnalyticsPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid_payload' };
  }

  const event = raw.event;
  if (typeof event !== 'string') {
    return { ok: false, error: 'missing_event' };
  }

  const optionalPath = raw.path;
  if (optionalPath !== undefined && !ALLOWED_PATHS.has(optionalPath)) {
    return { ok: false, error: 'invalid_path' };
  }
  const optionalLocale = raw.locale;
  if (optionalLocale !== undefined && !ALLOWED_LOCALES.has(optionalLocale)) {
    return { ok: false, error: 'invalid_locale' };
  }

  const path = optionalPath ?? '/ocr';
  const locale = optionalLocale ?? (path.startsWith('/en') ? 'en' : 'de');

  if (event === 'pageview') {
    if (!checkAllowedKeys(raw, new Set(['event', 'path', 'locale']))) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (!ALLOWED_PATHS.has(raw.path) || !ALLOWED_LOCALES.has(raw.locale)) {
      return { ok: false, error: 'invalid_pageview' };
    }
    return {
      ok: true,
      value: {
        event,
        path: raw.path,
        locale: raw.locale,
        detail: `path=${raw.path}|locale=${raw.locale}`,
      },
    };
  }

  if (SIMPLE_EVENTS.has(event)) {
    if (!checkAllowedKeys(raw, new Set(['event', 'path', 'locale']))) {
      return { ok: false, error: 'unexpected_fields' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `locale=${locale}`,
      },
    };
  }

  if (event === 'ocr_started') {
    if (
      !checkAllowedKeys(
        raw,
        new Set(['event', 'mode', 'file_kind', 'pages', 'path', 'locale']),
      )
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (
      !ALLOWED_MODES.has(raw.mode) ||
      !ALLOWED_FILE_KINDS.has(raw.file_kind) ||
      !Number.isInteger(raw.pages) ||
      raw.pages < 1 ||
      raw.pages > 3
    ) {
      return { ok: false, error: 'invalid_ocr_started' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `mode=${raw.mode}|file=${raw.file_kind}|pages=${raw.pages}`,
      },
    };
  }

  if (event === 'ocr_completed') {
    if (
      !checkAllowedKeys(
        raw,
        new Set([
          'event',
          'mode',
          'doc_type',
          'runtime',
          'duration_bucket',
          'path',
          'locale',
        ]),
      )
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (
      !ALLOWED_MODES.has(raw.mode) ||
      !ALLOWED_DOC_TYPES.has(raw.doc_type) ||
      !ALLOWED_RUNTIMES.has(raw.runtime) ||
      !ALLOWED_DURATION_BUCKETS.has(raw.duration_bucket)
    ) {
      return { ok: false, error: 'invalid_ocr_completed' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `mode=${raw.mode}|doc_type=${raw.doc_type}|runtime=${raw.runtime}|dur=${raw.duration_bucket}`,
      },
    };
  }

  if (event === 'ocr_failed') {
    if (
      !checkAllowedKeys(
        raw,
        new Set(['event', 'reason_code', 'path', 'locale']),
      )
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (!ALLOWED_FAIL_REASONS.has(raw.reason_code)) {
      return { ok: false, error: 'invalid_ocr_failed' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `reason=${raw.reason_code}`,
      },
    };
  }

  if (event === 'result_copied' || event === 'result_downloaded') {
    if (
      !checkAllowedKeys(raw, new Set(['event', 'format', 'path', 'locale']))
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (!ALLOWED_FORMATS.has(raw.format)) {
      return { ok: false, error: 'invalid_format' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `format=${raw.format}`,
      },
    };
  }

  if (event === 'erechnung_checked') {
    if (
      !checkAllowedKeys(
        raw,
        new Set([
          'event',
          'input_kind',
          'source',
          'ampel',
          'tamper',
          'path',
          'locale',
        ]),
      )
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (
      !ALLOWED_ERECHNUNG_INPUT_KINDS.has(raw.input_kind) ||
      !ALLOWED_ERECHNUNG_SOURCES.has(raw.source) ||
      !ALLOWED_ERECHNUNG_AMPELS.has(raw.ampel) ||
      !ALLOWED_ERECHNUNG_TAMPERS.has(raw.tamper)
    ) {
      return { ok: false, error: 'invalid_erechnung_checked' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `kind=${raw.input_kind}|src=${raw.source}|ampel=${raw.ampel}|tamper=${raw.tamper}`,
      },
    };
  }

  if (event === 'sample_downloaded') {
    if (
      !checkAllowedKeys(raw, new Set(['event', 'sample_id', 'path', 'locale']))
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (!ALLOWED_SAMPLE_IDS.has(raw.sample_id)) {
      return { ok: false, error: 'invalid_sample_downloaded' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `sample=${raw.sample_id}`,
      },
    };
  }

  if (event === 'outbound_click') {
    if (
      !checkAllowedKeys(raw, new Set(['event', 'target', 'path', 'locale']))
    ) {
      return { ok: false, error: 'unexpected_fields' };
    }
    if (!ALLOWED_TARGETS.has(raw.target)) {
      return { ok: false, error: 'invalid_target' };
    }
    return {
      ok: true,
      value: {
        event,
        path,
        locale,
        detail: `target=${raw.target}`,
      },
    };
  }

  return { ok: false, error: 'unknown_event' };
}

/**
 * Builds the Matomo tracking API form parameters for a validated content-free event.
 * Never includes visitor IP (`cip`), visitor ID (`_id`/`cid`/`uid`), or brand UA.
 */
export function buildMatomoParams(validated, siteId) {
  const category =
    validated.event === 'erechnung_checked' ||
    validated.event === 'sample_downloaded' ||
    validated.path === '/erechnung' ||
    validated.path === '/en/erechnung'
      ? 'demo_erechnung'
      : 'demo_ocr';
  return new URLSearchParams({
    rec: '1',
    apiv: '1',
    idsite: String(siteId),
    send_image: '0',
    url: `https://demo.klaracase.de${validated.path}`,
    e_c: category,
    e_a: validated.event,
    e_n: validated.detail,
    ua: NEUTRAL_MATOMO_UA,
  });
}

/**
 * Fires a non-blocking Matomo tracking POST with a 2s abort timeout.
 * No-op when `matomoUrl` or `matomoSiteId` is empty.
 */
export function forwardToMatomo({
  validated,
  matomoUrl,
  matomoSiteId,
  fetchImpl = globalThis.fetch,
}) {
  const baseUrl = String(matomoUrl ?? '').trim().replace(/\/+$/, '');
  const siteId = String(matomoSiteId ?? '').trim();
  if (!baseUrl || !siteId || typeof fetchImpl !== 'function') {
    return false;
  }

  const endpoint = `${baseUrl}/matomo.php`;
  const params = buildMatomoParams(validated, siteId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  Promise.resolve(
    fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        'User-Agent': NEUTRAL_MATOMO_UA,
      },
      body: params.toString(),
      signal: controller.signal,
    }),
  )
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));

  return true;
}
