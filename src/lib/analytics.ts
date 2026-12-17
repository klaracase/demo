/**
 * Privacy-first client-side funnel analytics for demo.klaracase.de (ADR-075 / ADR-079).
 *
 * - Content-free allowlisted funnel events only (never filenames, document text, OCR JSON,
 *   amounts, or visitor identifiers).
 * - Automatically stops all counting when Global Privacy Control (`navigator.globalPrivacyControl === true`)
 *   or Do Not Track (`navigator.doNotTrack === '1'`) is active.
 * - Quiet user opt-out persisted as a single boolean flag under `klaracase-demo.count-off`
 *   (never written while counting is on; unreadable storage counts as opted out).
 * - Dispatches strictly to first-party `/api/analytics/event` via sendBeacon / keepalive fetch,
 *   keeping strict COEP: require-corp and CSP connect-src 'self' 100% intact.
 */

import type { OcrMode, OcrRuntimeKind } from './ocr-runtime.ts';
import type { Locale } from './verify.ts';

export const COUNTING_OFF_KEY = 'klaracase-demo.count-off';
const OFF_VALUE = '1';
const ANALYTICS_ENDPOINT = '/api/analytics/event';

export type AnalyticsPath =
  | '/'
  | '/en'
  | '/ocr'
  | '/en/ocr'
  | '/erechnung'
  | '/en/erechnung';
export type AnalyticsDocType =
  | 'rechnung'
  | 'kassenbon'
  | 'kontoauszug'
  | 'lohnabrechnung'
  | 'other'
  | 'unknown';
export type DurationBucket = '<10s' | '10-30s' | '30-60s' | '>60s';
export type OcrFailReason =
  | 'aborted'
  | 'model_load_failed'
  | 'oom'
  | 'unsupported_file'
  | 'inference_error'
  | 'storage_error'
  | 'unknown';
export type ResultFormat = 'summary' | 'json' | 'markdown';
export type OutboundTarget =
  | 'oem-sdk'
  | 'huggingface'
  | 'klaracase'
  | 'github-erechnung'
  | 'github-demo'
  | 'support';
export type ErechnungInputKind = 'pdf' | 'xml';
export type ErechnungSourceKind = 'sample' | 'upload';
export type ErechnungAmpelKind = 'green' | 'amber' | 'red';
export type ErechnungTamperKind = 'none' | 'detected';
export type ErechnungSampleId = 'fake-iban' | 'valid-zugferd' | 'xrechnung-ubl';

export type AnalyticsEventPayload =
  | { event: 'pageview'; path: AnalyticsPath; locale: Locale }
  | { event: 'demo_report_opened'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'model_download_started'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'model_download_paused'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'model_download_resumed'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'model_download_completed'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'model_deleted'; path?: AnalyticsPath; locale?: Locale }
  | {
      event: 'ocr_started';
      mode: OcrMode;
      file_kind: 'image' | 'pdf';
      pages: 1 | 2 | 3;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'ocr_completed';
      mode: OcrMode;
      doc_type: AnalyticsDocType;
      runtime: OcrRuntimeKind;
      duration_bucket: DurationBucket;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'ocr_failed';
      reason_code: OcrFailReason;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'result_copied';
      format: ResultFormat;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'result_downloaded';
      format: ResultFormat;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | { event: 'pwa_install_clicked'; path?: AnalyticsPath; locale?: Locale }
  | { event: 'pwa_installed'; path?: AnalyticsPath; locale?: Locale }
  | {
      event: 'erechnung_checked';
      input_kind: ErechnungInputKind;
      source: ErechnungSourceKind;
      ampel: ErechnungAmpelKind;
      tamper: ErechnungTamperKind;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'sample_downloaded';
      sample_id: ErechnungSampleId;
      path?: AnalyticsPath;
      locale?: Locale;
    }
  | {
      event: 'outbound_click';
      target: OutboundTarget;
      path?: AnalyticsPath;
      locale?: Locale;
    };

export interface CountingState {
  off: boolean;
  byBrowserSignal: boolean;
}

export interface AnalyticsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface DemoAnalytics {
  state(): CountingState;
  allowed(): boolean;
  setOff(off: boolean): void;
  subscribe(listener: () => void): () => void;
  track(payload: AnalyticsEventPayload): boolean;
}

export interface PrivacyNavigatorLike {
  globalPrivacyControl?: boolean;
  doNotTrack?: string | null;
}

export function browserPrivacySignal(
  nav: PrivacyNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as Navigator & PrivacyNavigatorLike)
    : undefined,
  win: { doNotTrack?: string | null } | undefined = typeof window !== 'undefined'
    ? (window as Window & { doNotTrack?: string | null })
    : undefined,
): boolean {
  if (nav?.globalPrivacyControl === true) return true;
  if (nav?.doNotTrack === '1') return true;
  if (win?.doNotTrack === '1') return true;
  return false;
}

export function durationBucket(latencyMs: number): DurationBucket {
  if (latencyMs < 10_000) return '<10s';
  if (latencyMs < 30_000) return '10-30s';
  if (latencyMs < 60_000) return '30-60s';
  return '>60s';
}

export function normalizeAnalyticsDocType(raw: unknown): AnalyticsDocType {
  if (
    raw === 'rechnung' ||
    raw === 'kassenbon' ||
    raw === 'kontoauszug' ||
    raw === 'lohnabrechnung' ||
    raw === 'other'
  ) {
    return raw;
  }
  return 'unknown';
}

export function classifyOcrFailureReason(
  err: unknown,
  aborted: boolean,
): OcrFailReason {
  if (aborted) return 'aborted';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (msg.includes('unsupported_file_type')) return 'unsupported_file';
  if (msg.includes('memory') || msg.includes('oom') || msg.includes('allocation')) {
    return 'oom';
  }
  if (msg.includes('storage') || msg.includes('opfs') || msg.includes('indexeddb')) {
    return 'storage_error';
  }
  if (msg.includes('load') || msg.includes('mmproj') || msg.includes('wasm')) {
    return 'model_load_failed';
  }
  if (msg) return 'inference_error';
  return 'unknown';
}

function readOff(storage: AnalyticsStorage | null): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(COUNTING_OFF_KEY) === OFF_VALUE;
  } catch {
    return true;
  }
}

export interface CreateDemoAnalyticsOptions {
  storage?: AnalyticsStorage | null;
  hasBrowserSignal?: () => boolean;
  sendBeacon?: (url: string, data?: BodyInit | null) => boolean;
  fetchImpl?: typeof globalThis.fetch;
}

export function createDemoAnalytics(
  options: CreateDemoAnalyticsOptions = {},
): DemoAnalytics {
  const storage: AnalyticsStorage | null =
    options.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;

  const hasBrowserSignal =
    options.hasBrowserSignal ?? (() => browserPrivacySignal());

  const listeners = new Set<() => void>();
  let chosenOff = readOff(storage);

  const notify = () => {
    for (const fn of listeners) fn();
  };

  const state = (): CountingState => {
    const byBrowserSignal = hasBrowserSignal();
    return { off: chosenOff || byBrowserSignal, byBrowserSignal };
  };

  const allowed = (): boolean => !state().off;

  const setOff = (off: boolean): void => {
    chosenOff = off;
    try {
      if (off) {
        storage?.setItem(COUNTING_OFF_KEY, OFF_VALUE);
      } else {
        storage?.removeItem(COUNTING_OFF_KEY);
      }
    } catch {
      // Choice stays in memory for this visit if storage refuses writes.
    }
    notify();
  };

  const track = (payload: AnalyticsEventPayload): boolean => {
    if (!allowed()) return false;
    const body = JSON.stringify(payload);

    try {
      const beaconFn =
        options.sendBeacon ??
        (typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
          ? navigator.sendBeacon.bind(navigator)
          : undefined);

      if (beaconFn) {
        const sent = beaconFn(
          ANALYTICS_ENDPOINT,
          new Blob([body], { type: 'application/json' }),
        );
        if (sent) return true;
      }

      const fetchFn =
        options.fetchImpl ??
        (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);
      if (fetchFn) {
        void Promise.resolve(
          fetchFn(ANALYTICS_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            keepalive: true,
          }),
        ).catch(() => undefined);
        return true;
      }
    } catch {
      // Never affect user experience on analytics failure.
    }
    return false;
  };

  return {
    state,
    allowed,
    setOff,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    track,
  };
}
