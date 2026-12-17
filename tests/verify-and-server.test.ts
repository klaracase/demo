// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDemoServer } from '../server/server.mjs';
import { DEMO_REPORT } from '../src/lib/demo-report.ts';
import {
  normalizeExtractedJson,
  validateIban,
  verifyAccountingJson,
} from '../src/lib/verify.ts';

describe('Accounting verification', () => {
  it('verifies valid invoice, detects VAT mismatch and invalid IBAN, and handles other', () => {
    const ok = verifyAccountingJson(
      DEMO_REPORT.json as unknown as Record<string, unknown>,
      'de',
    );
    expect(ok.status).toBe('green');
    expect(ok.reconciled).toBe(true);
    expect(validateIban(DEMO_REPORT.json.vendor_iban)).toBe(true);

    const bad = verifyAccountingJson(
      {
        ...DEMO_REPORT.json,
        total_gross_cents: 999999,
        vendor_iban: 'DE00700500000048192035',
      },
      'en',
    );
    expect(bad.status).toBe('red');
    expect(bad.errors.length).toBeGreaterThanOrEqual(2);

    const normalized = normalizeExtractedJson({
      doc_type: 'rechnung',
      issue_date: '2026-11-12',
    });
    expect(normalized?.issue_date).toBe('12.11.2026');

    const other = verifyAccountingJson(
      { doc_type: 'other', document_category: 'bescheid', title: 'Steuerbescheid' },
      'de',
    );
    expect(other.status).toBe('neutral');
  });
});

describe('COOP/COEP Range server and PWA manifest/SW', () => {
  let tmpRoot: string;
  let baseUrl: string;
  let server: ReturnType<typeof createDemoServer>;
  const fakeWeights = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');

  beforeAll(async () => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'kc-demo-srv-'));
    const distDir = join(tmpRoot, 'dist');
    const modelDir = join(tmpRoot, 'models');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(distDir, { recursive: true });
    mkdirSync(modelDir, { recursive: true });
    writeFileSync(join(distDir, 'index.html'), '<!doctype html><html><body>demo</body></html>');
    writeFileSync(
      join(distDir, 'manifest.webmanifest'),
      readFileSync(resolve('public/manifest.webmanifest')),
    );
    writeFileSync(join(distDir, 'sw.js'), readFileSync(resolve('public/sw.js')));
    writeFileSync(join(modelDir, 'klaracase-beleg-ocr-0.8b-Q4_K_M.gguf'), fakeWeights);
    writeFileSync(join(modelDir, 'mmproj-klaracase-beleg-ocr-0.8b-F16.gguf'), fakeWeights);

    server = createDemoServer({ distDir, modelDir });
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', resolveListen);
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('serves /healthcheck, SPA routes, COOP/COEP headers, and strict CSP', async () => {
    const hc = await fetch(`${baseUrl}/healthcheck`);
    expect(hc.status).toBe(200);
    expect(hc.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(hc.headers.get('cross-origin-embedder-policy')).toBe('require-corp');
    expect(hc.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(hc.headers.get('content-security-policy')).toContain("'wasm-unsafe-eval'");
    expect(hc.headers.get('content-security-policy')).not.toContain('unsafe-inline');
    const body = await hc.json();
    expect(body.status).toBe('ok');
    expect(body.local_models).toEqual({ weights: true, mmproj: true });

    for (const route of [
      '/',
      '/en',
      '/ocr',
      '/en/ocr',
      '/erechnung',
      '/en/erechnung',
      '/zugferd',
      '/en/zugferd',
    ]) {
      const r = await fetch(`${baseUrl}${route}`);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toContain('text/html');
    }
  });

  it('serves PDF and XML sample assets with exact MIME types and strict headers', async () => {
    const { mkdirSync } = await import('node:fs');
    const samplesDir = join(tmpRoot, 'dist', 'samples');
    mkdirSync(samplesDir, { recursive: true });
    writeFileSync(join(samplesDir, 'test.pdf'), '%PDF-1.7\n');
    writeFileSync(join(samplesDir, 'test.xml'), '<?xml version="1.0"?><Invoice/>');

    const pdfRes = await fetch(`${baseUrl}/samples/test.pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');
    expect(pdfRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');

    const xmlRes = await fetch(`${baseUrl}/samples/test.xml`);
    expect(xmlRes.status).toBe(200);
    expect(xmlRes.headers.get('content-type')).toBe('application/xml; charset=utf-8');
  });

  it('serves valid PWA manifest.webmanifest and sw.js excluding /models/', async () => {
    const manifestResp = await fetch(`${baseUrl}/manifest.webmanifest`);
    expect(manifestResp.status).toBe(200);
    const manifest = await manifestResp.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/ocr');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const swResp = await fetch(`${baseUrl}/sw.js`);
    expect(swResp.status).toBe(200);
    const swText = await swResp.text();
    expect(swText).toContain('kc-beleg-ocr-shell-v9');
    expect(swText).toContain('/erechnung-wasm/klaracase_erechnung_bg.wasm');
    expect(swText).toContain('/samples/fake-iban-tampered-zugferd.pdf');
    expect(swText).toContain('/models/');
  });

  it('serves GGUF weights with full HTTP Range (206), open-ended Range, HEAD, and 416', async () => {
    const url = `${baseUrl}/models/klaracase-beleg-ocr-0.8b-Q4_K_M.gguf`;

    const head = await fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('accept-ranges')).toBe('bytes');
    expect(head.headers.get('content-length')).toBe(String(fakeWeights.length));

    const r1 = await fetch(url, { headers: { Range: 'bytes=0-9' } });
    expect(r1.status).toBe(206);
    expect(r1.headers.get('content-range')).toBe(`bytes 0-9/${fakeWeights.length}`);
    expect(await r1.text()).toBe('0123456789');

    const r2 = await fetch(url, { headers: { Range: 'bytes=10-' } });
    expect(r2.status).toBe(206);
    expect(r2.headers.get('content-range')).toBe(
      `bytes 10-${fakeWeights.length - 1}/${fakeWeights.length}`,
    );
    expect(await r2.text()).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');

    const r416 = await fetch(url, { headers: { Range: 'bytes=99999-' } });
    expect(r416.status).toBe(416);
    expect(r416.headers.get('content-range')).toBe(`bytes */${fakeWeights.length}`);
  });
});
