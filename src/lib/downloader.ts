/**
 * Resumable HTTP Range downloader for OPFS model weights.
 *
 * Pattern modeled on klaracase/resources/pwa/net.ts:
 * - Resumes from persisted OPFS byte offset via `Range: bytes=<offset>-`
 * - Validates `206 Partial Content` Content-Range start offset (and skips already-stored bytes on 200 fallback)
 * - Cuts stalled streams after `stallMs` and retries up to `maxTries` with linear backoff
 * - Supports clean Pause (flushes and keeps OPFS partial bytes) and Cancel (deletes partial bytes)
 * - Verifies exact byte length and SHA-256 digest before marking ready
 */

import {
  MODEL_FILES,
  buildModelFileUrl,
  type PinnedModelFile,
} from './model-manifest.ts';
import type { ModelStore } from './opfs-store.ts';

export const DEFAULT_STALL_MS = 20_000;
export const DEFAULT_MAX_TRIES = 5;

export class ModelDownloadError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ModelDownloadError';
    this.status = status;
    this.code = code;
  }
}

export interface DownloadProgress {
  phase: 'downloading' | 'verifying';
  fileIndex: number;
  fileCount: number;
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
}

export interface DownloadBundleOptions {
  store: ModelStore;
  modelBaseUrl: string;
  files?: readonly PinnedModelFile[];
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  stallMs?: number;
  maxTries?: number;
  onProgress?: (progress: DownloadProgress) => void;
}

export function parseContentRangeStart(header: string | null): number | null {
  if (!header) return null;
  const match = /^bytes (\d+)-\d+\/\d+$/.exec(header.trim());
  return match?.[1] !== undefined ? Number(match[1]) : null;
}

type AttemptOutcome = { kind: 'done' } | { kind: 'retry'; progressed: boolean };

export async function downloadSingleFile(
  file: PinnedModelFile,
  url: string,
  options: {
    store: ModelStore;
    signal?: AbortSignal;
    fetchFn: typeof fetch;
    now: () => number;
    wait: (ms: number) => Promise<void>;
    stallMs: number;
    maxTries: number;
    onBytes: (fileReceived: number, speedBps: number) => void;
  },
): Promise<void> {
  const writer = await options.store.openWriter(file);
  let received = writer.offset;
  let speedBps = 0;
  let lastTickAt = options.now();
  let bytesSinceTick = 0;

  options.onBytes(received, 0);

  try {
    if (received >= file.size) {
      return;
    }

    const runAttempt = async (): Promise<AttemptOutcome> => {
      const controller = new AbortController();
      let stalled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

      const cut = () => {
        controller.abort();
        void reader?.cancel().catch(() => undefined);
      };
      const onOuterAbort = () => cut();
      options.signal?.addEventListener('abort', onOuterAbort);

      const armStallTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          stalled = true;
          cut();
        }, options.stallMs);
      };

      const startedAt = received;
      try {
        armStallTimer();
        const headers: HeadersInit | undefined =
          received > 0 ? { Range: `bytes=${received}-` } : undefined;
        const response = await options.fetchFn(url, {
          method: 'GET',
          credentials: 'omit',
          cache: 'no-store',
          headers,
          signal: controller.signal,
        });

        if (response.status >= 400 && response.status < 500) {
          throw new ModelDownloadError(
            response.status,
            'http_client_error',
            `Download failed with HTTP ${response.status}`,
          );
        }
        if (!response.ok || response.body === null) {
          return { kind: 'retry', progressed: false };
        }

        let skip = 0;
        if (response.status === 206) {
          const start = parseContentRangeStart(response.headers.get('Content-Range'));
          if (start !== received) {
            throw new ModelDownloadError(
              206,
              'range_mismatch',
              `Unexpected Content-Range start ${String(start)} (expected ${received})`,
            );
          }
        } else {
          // Server ignored Range and returned 200 full stream: skip already persisted bytes.
          skip = received;
        }

        reader = response.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          armStallTimer();

          let bytes = value;
          if (skip > 0) {
            const drop = Math.min(skip, bytes.byteLength);
            skip -= drop;
            bytes = bytes.subarray(drop);
          }
          if (bytes.byteLength === 0) continue;

          if (received + bytes.byteLength > file.size) {
            throw new ModelDownloadError(
              response.status,
              'size_exceeded',
              `Received more bytes than pinned size for ${file.name}`,
            );
          }

          await writer.write(bytes);
          received += bytes.byteLength;
          bytesSinceTick += bytes.byteLength;

          const tNow = options.now();
          const dtMs = tNow - lastTickAt;
          if (dtMs >= 250 || received === file.size) {
            const inst = dtMs > 0 ? (bytesSinceTick * 1000) / dtMs : speedBps;
            speedBps = speedBps > 0 ? speedBps * 0.65 + inst * 0.35 : inst;
            lastTickAt = tNow;
            bytesSinceTick = 0;
          }
          options.onBytes(received, speedBps);
        }

        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        return received === file.size
          ? { kind: 'done' }
          : { kind: 'retry', progressed: received > startedAt };
      } catch (err) {
        if (err instanceof ModelDownloadError) throw err;
        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (!stalled && !(err instanceof TypeError)) {
          throw err;
        }
        return { kind: 'retry', progressed: received > startedAt };
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onOuterAbort);
      }
    };

    let failures = 0;
    for (;;) {
      const outcome = await runAttempt();
      if (outcome.kind === 'done') return;
      failures = outcome.progressed ? 1 : failures + 1;
      if (failures >= options.maxTries) {
        throw new ModelDownloadError(
          0,
          'stalled',
          `Download stalled for ${file.name} after ${options.maxTries} attempts`,
        );
      }
      await options.wait(1000 * failures);
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
    }
  } finally {
    // Always flush and close OPFS writable stream so partial bytes survive pause/reload!
    await writer.close();
  }
}

export async function downloadModelBundle(
  options: DownloadBundleOptions,
): Promise<void> {
  const files = options.files ?? MODEL_FILES;
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const now = options.now ?? Date.now;
  const wait =
    options.wait ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const stallMs = options.stallMs ?? DEFAULT_STALL_MS;
  const maxTries = options.maxTries ?? DEFAULT_MAX_TRIES;

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const status = await options.store.getStatus(files);
  const completedByFile: Record<string, number> = { ...status.perFileBytes };

  const emitProgress = (
    phase: 'downloading' | 'verifying',
    fileIndex: number,
    fileName: string,
    speedBps: number,
  ) => {
    const receivedBytes = files.reduce(
      (sum, f) => sum + (completedByFile[f.name] ?? 0),
      0,
    );
    const percent =
      totalBytes > 0 ? Math.min(100, (receivedBytes / totalBytes) * 100) : 0;
    options.onProgress?.({
      phase,
      fileIndex,
      fileCount: files.length,
      fileName,
      receivedBytes,
      totalBytes,
      percent,
      speedBytesPerSec: speedBps,
    });
  };

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    if (status.perFileVerified[file.name]) {
      completedByFile[file.name] = file.size;
      emitProgress('downloading', i, file.name, 0);
      continue;
    }

    const url = buildModelFileUrl(options.modelBaseUrl, file.name);
    await downloadSingleFile(file, url, {
      store: options.store,
      signal: options.signal,
      fetchFn,
      now,
      wait,
      stallMs,
      maxTries,
      onBytes: (fileReceived, speedBps) => {
        completedByFile[file.name] = fileReceived;
        emitProgress('downloading', i, file.name, speedBps);
      },
    });

    emitProgress('verifying', i, file.name, 0);
    const ok = await options.store.verifyFile(
      file,
      () => emitProgress('verifying', i, file.name, 0),
      options.signal,
    );
    if (!ok) {
      throw new ModelDownloadError(
        0,
        'checksum_mismatch',
        `Integrity verification (SHA-256) failed for ${file.name}`,
      );
    }
  }
}
