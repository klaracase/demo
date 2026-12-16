// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  createDocumentLibrary,
  createMemoryPageBlobStore,
} from '../src/lib/doc-library.ts';
import type { PreparedPage } from '../src/lib/document-prep.ts';

function makePage(pageNumber: number, byteVal: number): PreparedPage {
  const buf = new Uint8Array([0xff, 0xd8, byteVal, 0xff, 0xd9]).buffer;
  return {
    pageNumber,
    jpegBytes: buf,
    previewUrl: `blob:page-${pageNumber}`,
    width: 800,
    height: 1100,
  };
}

describe('TinyBase persistent document library', () => {
  it('adds, lists, updates, restores pages, and deletes documents cleanly', async () => {
    let clock = 1_700_000_000_000;
    const blobStore = createMemoryPageBlobStore();
    const lib = createDocumentLibrary({
      useIndexedDb: false,
      blobStore,
      now: () => (clock += 1000),
    });
    await lib.init();

    const listener = vi.fn();
    const unsub = lib.subscribe(listener);

    expect(lib.listDocuments()).toEqual([]);
    expect(lib.getActiveDocId()).toBeNull();

    const doc1 = await lib.addDocument({
      name: 'rechnung-januar.pdf',
      mimeType: 'application/pdf',
      pages: [makePage(1, 0x11), makePage(2, 0x22)],
      truncatedFromPages: 5,
      mode: 'json',
    });

    expect(doc1.status).toBe('pending');
    expect(doc1.pageCount).toBe(2);
    expect(doc1.truncatedFromPages).toBe(5);
    expect(lib.getActiveDocId()).toBe(doc1.id);
    expect(listener).toHaveBeenCalled();

    const restoredPages = await lib.loadDocumentPages(doc1.id);
    expect(restoredPages).toHaveLength(2);
    expect(new Uint8Array(restoredPages[0]!.jpegBytes)[2]).toBe(0x11);
    expect(new Uint8Array(restoredPages[1]!.jpegBytes)[2]).toBe(0x22);

    await lib.saveDocumentResults(doc1.id, {
      mode: 'json',
      status: 'done',
      latencyMs: 3200,
      results: [
        {
          pageNumber: 1,
          mode: 'json',
          rawText: '{"doc_type":"rechnung","total_gross_cents":6400}',
          parsedJson: { doc_type: 'rechnung', total_gross_cents: 6400 },
          latencyMs: 3200,
        },
      ],
    });

    const updated = lib.getDocument(doc1.id);
    expect(updated?.status).toBe('done');
    expect(updated?.latencyMs).toBe(3200);
    expect(updated?.results).toHaveLength(1);
    expect(updated?.results[0]?.parsedJson?.total_gross_cents).toBe(6400);

    await lib.updateDocumentMode(doc1.id, 'markdown');
    expect(lib.getDocument(doc1.id)?.mode).toBe('markdown');

    const doc2 = await lib.addDocument({
      name: 'bewirtung.jpg',
      mimeType: 'image/jpeg',
      pages: [makePage(1, 0x33)],
      truncatedFromPages: null,
      mode: 'json',
    });

    // Sorted newest first
    const list = lib.listDocuments();
    expect(list.map((d) => d.id)).toEqual([doc2.id, doc1.id]);
    expect(lib.getActiveDocId()).toBe(doc2.id);

    // Deleting active doc falls back to remaining doc and clears blobs
    await lib.deleteDocument(doc2.id);
    expect(lib.listDocuments().map((d) => d.id)).toEqual([doc1.id]);
    expect(lib.getActiveDocId()).toBe(doc1.id);
    expect(await blobStore.getPages(doc2.id, 1)).toEqual([]);

    // Clearing all wipes both store and blobs
    await lib.clearAll();
    expect(lib.listDocuments()).toEqual([]);
    expect(lib.getActiveDocId()).toBeNull();
    expect(await blobStore.getPages(doc1.id, 2)).toEqual([]);

    unsub();
    await lib.destroy();
  });
});
