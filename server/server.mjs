#!/usr/bin/env node
/**
 * Minimal static + HTTP Range + COOP/COEP server for demo.klaracase.de.
 *
 * Zero server-side ML inference: serves the installable browser PWA, self-hosted
 * WASM/fonts/PDF.js assets, /healthcheck, /config.json, and GGUF weights at
 * /models/*.gguf with full RFC 9110 Range (206 Partial Content) support.
 */

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ANALYTICS_MAX_BODY_BYTES,
  forwardToMatomo,
  validateAnalyticsPayload,
} from './analytics.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.gguf': 'application/octet-stream',
  '.pdf': 'application/pdf',
  '.xml': 'application/xml; charset=utf-8',
};

const SPA_ROUTES = new Set([
  '/',
  '/en',
  '/ocr',
  '/en/ocr',
  '/erechnung',
  '/en/erechnung',
  '/zugferd',
  '/en/zugferd',
]);

function resolveModelFile(explicitPath, modelDir, candidates) {
  if (explicitPath && existsSync(explicitPath)) {
    return explicitPath;
  }
  if (!modelDir) return null;
  for (const name of candidates) {
    const p = resolve(modelDir, name);
    if (existsSync(p)) return p;
  }
  return null;
}

export function buildCspHeader(modelBaseUrl) {
  let extraConnect = '';
  if (modelBaseUrl && /^https?:\/\//i.test(modelBaseUrl)) {
    try {
      extraConnect = ` ${new URL(modelBaseUrl).origin}`;
    } catch {
      extraConnect = '';
    }
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${extraConnect}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return { invalid: true };

  const startStr = match[1];
  const endStr = match[2];
  if (startStr === '' && endStr === '') return { invalid: true };

  let start;
  let end;
  if (startStr === '') {
    const suffixLen = Number(endStr);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return { invalid: true };
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? totalSize - 1 : Number(endStr);
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return { invalid: true };
  }
  end = Math.min(end, totalSize - 1);
  return { invalid: false, start, end };
}

export function createDemoServer(options = {}) {
  const distDir = resolve(options.distDir ?? process.env.DIST_DIR ?? resolve(ROOT, 'dist'));
  const modelDir = options.modelDir ?? process.env.MODEL_DIR ?? resolve(ROOT, 'models');
  const modelBaseUrl = options.modelBaseUrl ?? process.env.MODEL_BASE_URL ?? '/models';
  const matomoUrl = options.matomoUrl ?? process.env.MATOMO_URL ?? '';
  const matomoSiteId = options.matomoSiteId ?? process.env.MATOMO_SITE_ID ?? '';
  const matomoFetch = options.matomoFetch ?? globalThis.fetch;
  const weightsPath = resolveModelFile(
    options.weightsPath ?? process.env.MODEL_WEIGHTS_PATH,
    modelDir,
    [
      'klaracase-beleg-ocr-0.8b-Q4_K_M.gguf',
      'klaracase-beleg-ocr-0.8b-v10-Q4_K_M-deltanetF16.gguf',
    ],
  );
  const mmprojPath = resolveModelFile(
    options.mmprojPath ?? process.env.MODEL_MMPROJ_PATH,
    modelDir,
    [
      'mmproj-klaracase-beleg-ocr-0.8b-F16.gguf',
      'klaracase-beleg-ocr-0.8b-v10-mmproj-f16.gguf',
    ],
  );

  const modelRoutes = new Map();
  if (weightsPath) {
    modelRoutes.set('/models/klaracase-beleg-ocr-0.8b-Q4_K_M.gguf', weightsPath);
  }
  if (mmprojPath) {
    modelRoutes.set('/models/mmproj-klaracase-beleg-ocr-0.8b-F16.gguf', mmprojPath);
  }

  const csp = buildCspHeader(modelBaseUrl);

  function setBaseHeaders(res) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  }

  function sendJson(res, status, payload, cacheControl = 'no-store') {
    const body = Buffer.from(JSON.stringify(payload), 'utf-8');
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', body.length);
    res.setHeader('Cache-Control', cacheControl);
    res.end(body);
  }

  function serveFile(req, res, filePath, { supportRange = false, cacheControl } = {}) {
    if (!existsSync(filePath)) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    const stat = statSync(filePath);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }

    const ext = extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
    const etag = `"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;

    res.setHeader('Content-Type', mime);
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    if (cacheControl) {
      res.setHeader('Cache-Control', cacheControl);
    }
    if (supportRange) {
      res.setHeader('Accept-Ranges', 'bytes');
    }

    if (supportRange && req.headers.range) {
      const parsed = parseByteRange(req.headers.range, stat.size);
      if (parsed && parsed.invalid) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${stat.size}`);
        res.end();
        return;
      }
      if (parsed) {
        const len = parsed.end - parsed.start + 1;
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${parsed.start}-${parsed.end}/${stat.size}`);
        res.setHeader('Content-Length', len);
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = createReadStream(filePath, {
          start: parsed.start,
          end: parsed.end,
        });
        stream.on('error', () => {
          if (!res.headersSent) res.statusCode = 500;
          res.end();
        });
        stream.pipe(res);
        return;
      }
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', stat.size);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
    stream.pipe(res);
  }

  function handleAnalyticsEvent(req, res) {
    let total = 0;
    let overflow = false;
    const chunks = [];

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > ANALYTICS_MAX_BODY_BYTES) {
        overflow = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (overflow) {
        sendJson(res, 413, { error: 'payload_too_large' });
        return;
      }
      let parsed;
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        parsed = JSON.parse(text);
      } catch {
        sendJson(res, 400, { error: 'invalid_json' });
        return;
      }

      const check = validateAnalyticsPayload(parsed);
      if (!check.ok) {
        sendJson(res, 400, { error: check.error });
        return;
      }

      forwardToMatomo({
        validated: check.value,
        matomoUrl,
        matomoSiteId,
        fetchImpl: matomoFetch,
      });

      res.statusCode = 204;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
    });

    req.on('error', () => {
      if (!res.headersSent) {
        sendJson(res, 400, { error: 'bad_request' });
      }
    });
  }

  return createServer((req, res) => {
    setBaseHeaders(res);

    let pathname = '/';
    try {
      pathname = decodeURIComponent(
        new URL(req.url ?? '/', 'http://localhost').pathname,
      );
    } catch {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }

    if (pathname === '/api/analytics/event') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJson(res, 405, { error: 'method_not_allowed' });
        return;
      }
      handleAnalyticsEvent(req, res);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }

    if (pathname === '/healthcheck') {
      const payload = {
        status: 'ok',
        service: 'demo.klaracase.de',
        runtime: 'browser-wasm-pwa',
        model_base_url: modelBaseUrl,
        local_models: {
          weights: Boolean(weightsPath),
          mmproj: Boolean(mmprojPath),
        },
      };
      if (req.method === 'HEAD') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end();
        return;
      }
      sendJson(res, 200, payload, 'no-store');
      return;
    }

    if (pathname === '/config.json') {
      sendJson(res, 200, { modelBaseUrl }, 'no-store');
      return;
    }

    if (modelRoutes.has(pathname)) {
      serveFile(req, res, modelRoutes.get(pathname), {
        supportRange: true,
        cacheControl: 'public, max-age=86400',
      });
      return;
    }

    if (SPA_ROUTES.has(pathname.replace(/\/+$/, '') || '/')) {
      serveFile(req, res, resolve(distDir, 'index.html'), {
        cacheControl: 'no-cache',
      });
      return;
    }

    // Static assets inside dist/ (with strict directory traversal check).
    const safeRel = normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    const resolved = resolve(distDir, safeRel);
    if (!resolved.startsWith(`${distDir}/`)) {
      sendJson(res, 403, { error: 'forbidden' });
      return;
    }

    if (pathname === '/sw.js') {
      res.setHeader('Service-Worker-Allowed', '/');
      serveFile(req, res, resolved, { cacheControl: 'no-cache' });
      return;
    }

    const immutable =
      pathname.startsWith('/assets/') ||
      pathname.startsWith('/fonts/') ||
      pathname.startsWith('/wasm/') ||
      pathname.startsWith('/pdfjs/');

    const isErechnungWasm = pathname.startsWith('/erechnung-wasm/');

    serveFile(req, res, resolved, {
      supportRange: pathname.endsWith('.wasm'),
      cacheControl: immutable
        ? 'public, max-age=31536000, immutable'
        : isErechnungWasm
          ? 'public, max-age=86400'
          : 'public, max-age=300',
    });
  });
}

// Direct CLI entrypoint
const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? '3800');
  const server = createDemoServer();

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, host, () => {
    const shownHost = host.includes(':') ? `[${host}]` : host;
    console.log(`demo.klaracase.de listening on http://${shownHost}:${port}`);
  });
}
