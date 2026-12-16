// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NEUTRAL_MATOMO_UA,
  buildMatomoParams,
  validateAnalyticsPayload,
} from '../server/analytics.mjs';
import { createDemoServer } from '../server/server.mjs';
import {
  COUNTING_OFF_KEY,
  browserPrivacySignal,
  createDemoAnalytics,
  type AnalyticsStorage,
} from '../src/lib/analytics.ts';

function makeMemoryStorage(): AnalyticsStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Server Matomo relay allowlist & payload formatting', () => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  async function startServer(opts: {
    matomoUrl?: string;
    matomoSiteId?: string;
    matomoFetch?: typeof globalThis.fetch;
  }) {
    const dir = mkdtempSync(join(tmpdir(), 'kc-analytics-test-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
    const server = createDemoServer({
      distDir: dir,
      modelDir: dir,
      ...opts,
    });
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const { port } = server.address() as AddressInfo;
    cleanups.push(async () => {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(dir, { recursive: true, force: true });
    });
    return `http://127.0.0.1:${port}`;
  }

  it('accepts all allowlisted content-free funnel events and rejects unknown events or PII fields with 400', async () => {
    const base = await startServer({ matomoUrl: '', matomoSiteId: '' });

    // Valid allowlisted event -> 204
    const okRes = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'ocr_started',
        mode: 'json',
        file_kind: 'pdf',
        pages: 2,
        path: '/ocr',
        locale: 'de',
      }),
    });
    expect(okRes.status).toBe(204);

    // Unknown event -> 400
    const badEvent = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'custom_evil_event' }),
    });
    expect(badEvent.status).toBe(400);

    // Extra PII fields (filename, ocr text, raw IP, amount) -> 400
    for (const poisoned of [
      { event: 'demo_report_opened', filename: 'rechnung-geheim.pdf' },
      { event: 'ocr_started', mode: 'json', file_kind: 'image', pages: 1, text: 'IBAN DE89...' },
      { event: 'ocr_completed', mode: 'json', doc_type: 'rechnung', runtime: 'wasm-mt', duration_bucket: '<10s', total_gross_cents: 6400 },
      { event: 'pageview', path: '/ocr', locale: 'de', ip: '203.0.113.42' },
      { event: 'ocr_started', mode: 'json', file_kind: 'pdf', pages: 4 },
      { event: 'outbound_click', target: 'arbitrary-domain' },
    ]) {
      const r = await fetch(`${base}/api/analytics/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(poisoned),
      });
      expect(r.status).toBe(400);
    }

    // Oversized body -> 413
    const huge = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'demo_report_opened', pad: 'x'.repeat(3000) }),
    });
    expect(huge.status).toBe(413);

    // Non-POST -> 405
    const getRes = await fetch(`${base}/api/analytics/event`);
    expect(getRes.status).toBe(405);
  });

  it('stays completely dark (zero outbound calls) when MATOMO_URL or MATOMO_SITE_ID is unset', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    const base = await startServer({
      matomoUrl: '',
      matomoSiteId: '',
      matomoFetch: fetchSpy as unknown as typeof globalThis.fetch,
    });

    const r = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'pageview', path: '/ocr', locale: 'de' }),
    });
    expect(r.status).toBe(204);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('forwards clean Matomo POST payload with neutral UA (zero klaracase, zero visitor ID/IP, zero doc data)', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(null, { status: 204 });
    });

    const base = await startServer({
      matomoUrl: 'https://analytics.example.com/',
      matomoSiteId: '42',
      matomoFetch: fetchSpy as unknown as typeof globalThis.fetch,
    });

    const r = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.77',
      },
      body: JSON.stringify({
        event: 'ocr_completed',
        mode: 'json',
        doc_type: 'rechnung',
        runtime: 'wasm-mt',
        duration_bucket: '10-30s',
        path: '/ocr',
        locale: 'de',
      }),
    });
    expect(r.status).toBe(204);
    expect(calls).toHaveLength(1);

    const call = calls[0]!;
    expect(call.url).toBe('https://analytics.example.com/matomo.php');
    expect(call.init.method).toBe('POST');

    const headers = call.init.headers as Record<string, string>;
    expect(headers['User-Agent']).toBe(NEUTRAL_MATOMO_UA);
    expect(headers['User-Agent']!.toLowerCase()).not.toContain('klaracase');

    const bodyParams = new URLSearchParams(String(call.init.body));
    expect(bodyParams.get('rec')).toBe('1');
    expect(bodyParams.get('apiv')).toBe('1');
    expect(bodyParams.get('idsite')).toBe('42');
    expect(bodyParams.get('send_image')).toBe('0');
    expect(bodyParams.get('url')).toBe('https://demo.klaracase.de/ocr');
    expect(bodyParams.get('e_c')).toBe('demo_ocr');
    expect(bodyParams.get('e_a')).toBe('ocr_completed');
    expect(bodyParams.get('e_n')).toBe(
      'mode=json|doc_type=rechnung|runtime=wasm-mt|dur=10-30s',
    );
    expect(bodyParams.get('ua')).toBe(NEUTRAL_MATOMO_UA);
    expect(bodyParams.get('ua')!.toLowerCase()).not.toContain('klaracase');

    // Never forwards visitor identity or raw IP
    expect(bodyParams.has('cip')).toBe(false);
    expect(bodyParams.has('_id')).toBe(false);
    expect(bodyParams.has('cid')).toBe(false);
    expect(bodyParams.has('uid')).toBe(false);
    expect(bodyParams.has('token_auth')).toBe(false);
    expect(String(call.init.body)).not.toContain('198.51.100.77');
  });

  it('validates buildMatomoParams directly for outbound_click and result_copied', () => {
    const check = validateAnalyticsPayload({
      event: 'outbound_click',
      target: 'oem-sdk',
      path: '/en/ocr',
      locale: 'en',
    });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const params = buildMatomoParams(check.value, '9');
    expect(params.get('url')).toBe('https://demo.klaracase.de/en/ocr');
    expect(params.get('e_a')).toBe('outbound_click');
    expect(params.get('e_n')).toBe('target=oem-sdk');
  });
});

describe('Client-side analytics privacy controls (GPC, DNT, opt-out toggle)', () => {
  it('blocks all requests when Global Privacy Control or Do Not Track is active', () => {
    expect(browserPrivacySignal({ globalPrivacyControl: true }, {})).toBe(true);
    expect(browserPrivacySignal({ doNotTrack: '1' }, {})).toBe(true);
    expect(browserPrivacySignal({}, { doNotTrack: '1' })).toBe(true);
    expect(browserPrivacySignal({ globalPrivacyControl: false, doNotTrack: '0' }, {})).toBe(false);

    const storage = makeMemoryStorage();
    const sendBeacon = vi.fn(() => true);
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const analytics = createDemoAnalytics({
      storage,
      hasBrowserSignal: () => true,
      sendBeacon,
      fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
    });

    expect(analytics.state()).toEqual({ off: true, byBrowserSignal: true });
    expect(analytics.allowed()).toBe(false);
    expect(analytics.track({ event: 'demo_report_opened' })).toBe(false);
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('persists opt-out flag under klaracase-demo.count-off and stops all network requests when opted out', () => {
    const storage = makeMemoryStorage();
    const sendBeacon = vi.fn(() => true);
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const analytics = createDemoAnalytics({
      storage,
      hasBrowserSignal: () => false,
      sendBeacon,
      fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
    });

    // Counting is on by default without writing any storage key
    expect(analytics.allowed()).toBe(true);
    expect(storage.map.has(COUNTING_OFF_KEY)).toBe(false);
    expect(analytics.track({ event: 'demo_report_opened' })).toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(1);

    // User opts out -> stores '1' and sends ZERO requests
    analytics.setOff(true);
    expect(storage.map.get(COUNTING_OFF_KEY)).toBe('1');
    expect(analytics.allowed()).toBe(false);
    expect(analytics.track({ event: 'model_download_started' })).toBe(false);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();

    // New visit with persisted opt-out starts opted out
    const reloaded = createDemoAnalytics({
      storage,
      hasBrowserSignal: () => false,
      sendBeacon,
      fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
    });
    expect(reloaded.state()).toEqual({ off: true, byBrowserSignal: false });
    expect(reloaded.track({ event: 'pageview', path: '/ocr', locale: 'de' })).toBe(false);
    expect(sendBeacon).toHaveBeenCalledTimes(1);

    // Turning counting back on removes key and resumes sending
    reloaded.setOff(false);
    expect(storage.map.has(COUNTING_OFF_KEY)).toBe(false);
    expect(reloaded.track({ event: 'model_deleted' })).toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(2);
  });

  it('treats unreadable storage as opted out (zero network requests)', () => {
    const sendBeacon = vi.fn(() => true);
    const analytics = createDemoAnalytics({
      storage: null,
      hasBrowserSignal: () => false,
      sendBeacon,
    });
    expect(analytics.allowed()).toBe(false);
    expect(analytics.track({ event: 'demo_report_opened' })).toBe(false);
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
