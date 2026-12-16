// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  downloadModelBundle,
  ModelDownloadError,
} from '../src/lib/downloader.ts';
import type { PinnedModelFile } from '../src/lib/model-manifest.ts';
import { createOpfsModelStore } from '../src/lib/opfs-store.ts';
import { StreamingSha256 } from '../src/lib/sha256.ts';
import { FakeOpfsDirectory } from './fake-opfs.ts';

function sha256Node(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeStreamResponse(
  bytes: Uint8Array,
  status: number,
  headers: Record<string, string>,
  chunkSize = 1024,
  stopAfterChunks?: number,
): Response {
  let offset = 0;
  let emitted = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (stopAfterChunks !== undefined && emitted >= stopAfterChunks) {
        controller.close();
        return;
      }
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }
      const next = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.byteLength));
      offset += next.byteLength;
      emitted += 1;
      controller.enqueue(next);
    },
  });
  return new Response(body, { status, headers });
}

describe('StreamingSha256', () => {
  it('matches Node crypto SHA-256 across empty, short, and multi-block inputs', () => {
    const cases = [
      new Uint8Array(0),
      new TextEncoder().encode('abc'),
      new TextEncoder().encode(
        'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      ),
      Uint8Array.from({ length: 131_077 }, (_, i) => (i * 31 + 7) & 0xff),
    ];

    for (const input of cases) {
      const hasher = new StreamingSha256();
      // Feed in irregular slice sizes to exercise internal buffer boundaries
      for (let i = 0; i < input.length; i += 73) {
        hasher.update(input.subarray(i, Math.min(i + 73, input.length)));
      }
      expect(hasher.digestHex()).toBe(sha256Node(input));
    }
  });
});

describe('OPFS resumable HTTP Range downloader', () => {
  const weightsBytes = Uint8Array.from({ length: 8192 }, (_, i) => (i * 13) & 0xff);
  const mmprojBytes = Uint8Array.from({ length: 4096 }, (_, i) => (i * 7 + 3) & 0xff);

  const testFiles: PinnedModelFile[] = [
    {
      id: 'weights',
      name: 'model.gguf',
      labelDe: 'Modell',
      labelEn: 'Model',
      size: weightsBytes.byteLength,
      sha256: sha256Node(weightsBytes),
    },
    {
      id: 'mmproj',
      name: 'mmproj.gguf',
      labelDe: 'Projektor',
      labelEn: 'Projector',
      size: mmprojBytes.byteLength,
      sha256: sha256Node(mmprojBytes),
    },
  ];

  const fileBytesMap: Record<string, Uint8Array> = {
    '/models/model.gguf': weightsBytes,
    '/models/mmproj.gguf': mmprojBytes,
  };

  it('downloads both files into OPFS, verifies SHA-256, and exposes blobs', async () => {
    const root = new FakeOpfsDirectory();
    const store = createOpfsModelStore(async () => root);
    const seenPercents: number[] = [];

    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      const bytes = fileBytesMap[url];
      if (!bytes) return new Response(null, { status: 404 });
      return makeStreamResponse(
        bytes,
        200,
        { 'Content-Length': String(bytes.byteLength) },
        2048,
      );
    };

    await downloadModelBundle({
      store,
      modelBaseUrl: '/models',
      files: testFiles,
      fetchFn,
      onProgress: (p) => seenPercents.push(Math.round(p.percent)),
    });

    const status = await store.getStatus(testFiles);
    expect(status.ready).toBe(true);
    expect(status.partial).toBe(false);
    expect(status.storedBytes).toBe(weightsBytes.byteLength + mmprojBytes.byteLength);
    expect(seenPercents.at(-1)).toBe(100);

    const blobs = await store.openModelBlobs(testFiles);
    expect(blobs).toHaveLength(2);
    expect(new Uint8Array(await blobs[0]!.arrayBuffer())).toEqual(weightsBytes);
    expect(new Uint8Array(await blobs[1]!.arrayBuffer())).toEqual(mmprojBytes);
  });

  it('pauses mid-download, persists OPFS partial bytes across reload, and resumes via HTTP Range 206', async () => {
    const root = new FakeOpfsDirectory();
    const store1 = createOpfsModelStore(async () => root);
    const ac = new AbortController();
    const seenRanges: Array<string | null> = [];

    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      const bytes = fileBytesMap[url]!;
      const rangeHeader =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Range ?? null
          : null;
      seenRanges.push(rangeHeader);

      if (rangeHeader) {
        const start = Number(/^bytes=(\d+)-$/.exec(rangeHeader)![1]);
        const slice = bytes.subarray(start);
        return makeStreamResponse(
          slice,
          206,
          {
            'Content-Range': `bytes ${start}-${bytes.byteLength - 1}/${bytes.byteLength}`,
            'Content-Length': String(slice.byteLength),
          },
          2048,
        );
      }

      // First run: abort cleanly after writing 2 chunks (4096 bytes)
      let offset = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (offset >= 4096) {
            ac.abort();
            controller.close();
            return;
          }
          const next = bytes.subarray(offset, offset + 2048);
          offset += next.byteLength;
          controller.enqueue(next);
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Length': String(bytes.byteLength) },
      });
    };

    await expect(
      downloadModelBundle({
        store: store1,
        modelBaseUrl: '/models',
        files: testFiles,
        signal: ac.signal,
        fetchFn,
      }),
    ).rejects.toThrow();

    // Simulate page reload with a brand new store instance over the same OPFS root!
    const storeAfterReload = createOpfsModelStore(async () => root);
    const partialStatus = await storeAfterReload.getStatus(testFiles);
    expect(partialStatus.ready).toBe(false);
    expect(partialStatus.partial).toBe(true);
    expect(partialStatus.perFileBytes['model.gguf']).toBe(4096);

    // Resume download: must send `Range: bytes=4096-`
    await downloadModelBundle({
      store: storeAfterReload,
      modelBaseUrl: '/models',
      files: testFiles,
      fetchFn,
    });

    expect(seenRanges).toContain('bytes=4096-');
    const finalStatus = await storeAfterReload.getStatus(testFiles);
    expect(finalStatus.ready).toBe(true);
    expect(finalStatus.storedBytes).toBe(weightsBytes.byteLength + mmprojBytes.byteLength);
  });

  it('recovers from premature stream EOF via automatic Range retries', async () => {
    const root = new FakeOpfsDirectory();
    const store = createOpfsModelStore(async () => root);
    let calls = 0;

    const fetchFn: typeof fetch = async (input, init) => {
      calls += 1;
      const bytes = fileBytesMap[String(input)]!;
      const rangeHeader =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Range ?? null
          : null;
      const start = rangeHeader ? Number(/^bytes=(\d+)-$/.exec(rangeHeader)![1]) : 0;
      const slice = bytes.subarray(start);
      // Cut stream after 1 chunk on the first attempt for model.gguf
      const cutAfter = calls === 1 ? 1 : undefined;
      return makeStreamResponse(
        slice,
        start > 0 ? 206 : 200,
        start > 0
          ? { 'Content-Range': `bytes ${start}-${bytes.byteLength - 1}/${bytes.byteLength}` }
          : { 'Content-Length': String(bytes.byteLength) },
        2048,
        cutAfter,
      );
    };

    await downloadModelBundle({
      store,
      modelBaseUrl: '/models',
      files: testFiles,
      fetchFn,
      wait: async () => undefined,
    });

    expect(calls).toBe(3); // 2 calls for model.gguf (interrupted + resumed) + 1 for mmproj.gguf
    expect((await store.getStatus(testFiles)).ready).toBe(true);
  });

  it('rejects and cleans up corrupted files failing SHA-256 verification', async () => {
    const root = new FakeOpfsDirectory();
    const store = createOpfsModelStore(async () => root);
    const corrupted = weightsBytes.slice();
    corrupted[10] ^= 0xff;

    const fetchFn: typeof fetch = async () =>
      makeStreamResponse(corrupted, 200, {
        'Content-Length': String(corrupted.byteLength),
      });

    await expect(
      downloadModelBundle({
        store,
        modelBaseUrl: '/models',
        files: [testFiles[0]!],
        fetchFn,
      }),
    ).rejects.toThrow(ModelDownloadError);

    expect(await store.getFileSize('model.gguf')).toBe(0);
  });
});
