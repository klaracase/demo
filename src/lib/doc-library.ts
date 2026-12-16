/**
 * Persistent local document library backed by TinyBase + IndexedDB.
 *
 * - Document metadata, OCR status, mode, latency, timestamps, and per-page
 *   extracted outputs live in a TinyBase Store auto-persisted to IndexedDB.
 * - Rendered page JPEG ArrayBuffers live in a companion IndexedDB object store
 *   keyed by `[docId, pageNumber]`, staying 100% local on-device with zero server storage.
 */

import { createStore, type Store } from 'tinybase';
import {
  createIndexedDbPersister,
  type IndexedDbPersister,
} from 'tinybase/persisters/persister-indexed-db';
import type { PreparedPage } from './document-prep.ts';
import type { OcrMode } from './ocr-runtime.ts';

const TINYBASE_DB_NAME = 'klaracase-beleg-ocr-docs-tb';
const BLOBS_DB_NAME = 'klaracase-beleg-ocr-doc-blobs';
const BLOBS_DB_VERSION = 1;
const BLOBS_STORE_NAME = 'pages';

export type DocStatus = 'pending' | 'done' | 'error';

export interface StoredPageResult {
  pageNumber: number;
  mode: OcrMode;
  rawText: string;
  parsedJson: Record<string, unknown> | null;
  latencyMs: number;
}

export interface StoredDocument {
  id: string;
  name: string;
  mimeType: string;
  pageCount: number;
  truncatedFromPages: number;
  mode: OcrMode;
  status: DocStatus;
  errorMessage: string;
  latencyMs: number;
  createdAt: number;
  updatedAt: number;
  results: StoredPageResult[];
}

export interface StoredPageBlob {
  docId: string;
  pageNumber: number;
  jpegBytes: ArrayBuffer;
  width: number;
  height: number;
}

export interface PageBlobStore {
  putPages(docId: string, pages: readonly PreparedPage[]): Promise<void>;
  getPages(docId: string, pageCount: number): Promise<StoredPageBlob[]>;
  deleteDocPages(docId: string, pageCount: number): Promise<void>;
  clearAll(): Promise<void>;
}

export function createMemoryPageBlobStore(): PageBlobStore {
  const map = new Map<string, StoredPageBlob>();
  const key = (docId: string, pageNumber: number) => `${docId}:${pageNumber}`;

  return {
    async putPages(docId, pages) {
      for (const p of pages) {
        map.set(key(docId, p.pageNumber), {
          docId,
          pageNumber: p.pageNumber,
          jpegBytes: p.jpegBytes.slice(0),
          width: p.width,
          height: p.height,
        });
      }
    },
    async getPages(docId, pageCount) {
      const out: StoredPageBlob[] = [];
      for (let i = 1; i <= pageCount; i++) {
        const entry = map.get(key(docId, i));
        if (entry) {
          out.push({ ...entry, jpegBytes: entry.jpegBytes.slice(0) });
        }
      }
      return out;
    },
    async deleteDocPages(docId, pageCount) {
      for (let i = 1; i <= pageCount; i++) {
        map.delete(key(docId, i));
      }
    },
    async clearAll() {
      map.clear();
    },
  };
}

export function createIdbPageBlobStore(): PageBlobStore {
  function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(BLOBS_DB_NAME, BLOBS_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BLOBS_STORE_NAME)) {
          db.createObjectStore(BLOBS_STORE_NAME, {
            keyPath: ['docId', 'pageNumber'],
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open doc blobs DB'));
    });
  }

  return {
    async putPages(docId, pages) {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(BLOBS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(BLOBS_STORE_NAME);
        for (const p of pages) {
          store.put({
            docId,
            pageNumber: p.pageNumber,
            jpegBytes: p.jpegBytes.slice(0),
            width: p.width,
            height: p.height,
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },

    async getPages(docId, pageCount) {
      const db = await openDb();
      const out: StoredPageBlob[] = [];
      for (let i = 1; i <= pageCount; i++) {
        const rec = await new Promise<StoredPageBlob | undefined>((resolve, reject) => {
          const tx = db.transaction(BLOBS_STORE_NAME, 'readonly');
          const req = tx.objectStore(BLOBS_STORE_NAME).get([docId, i]);
          req.onsuccess = () => resolve(req.result as StoredPageBlob | undefined);
          req.onerror = () => reject(req.error);
        });
        if (rec) out.push(rec);
      }
      return out;
    },

    async deleteDocPages(docId, pageCount) {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(BLOBS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(BLOBS_STORE_NAME);
        for (let i = 1; i <= pageCount; i++) {
          store.delete([docId, i]);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },

    async clearAll() {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(BLOBS_STORE_NAME, 'readwrite');
        tx.objectStore(BLOBS_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}

export interface DocumentLibrary {
  readonly store: Store;
  init(): Promise<void>;
  listDocuments(): StoredDocument[];
  getDocument(docId: string): StoredDocument | null;
  getActiveDocId(): string | null;
  setActiveDocId(docId: string | null): Promise<void>;
  addDocument(params: {
    name: string;
    mimeType: string;
    pages: readonly PreparedPage[];
    truncatedFromPages: number | null;
    mode: OcrMode;
  }): Promise<StoredDocument>;
  updateDocumentMode(docId: string, mode: OcrMode): Promise<void>;
  saveDocumentResults(
    docId: string,
    params: {
      mode: OcrMode;
      status: DocStatus;
      results: StoredPageResult[];
      latencyMs: number;
      errorMessage?: string;
    },
  ): Promise<void>;
  loadDocumentPages(docId: string): Promise<PreparedPage[]>;
  deleteDocument(docId: string): Promise<void>;
  clearAll(): Promise<void>;
  subscribe(listener: () => void): () => void;
  destroy(): Promise<void>;
}

function parseResults(raw: unknown): StoredPageResult[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredPageResult[]) : [];
  } catch {
    return [];
  }
}

function rowToDocument(id: string, row: Record<string, unknown>): StoredDocument {
  const mode = row.mode === 'markdown' ? 'markdown' : 'json';
  const status: DocStatus =
    row.status === 'done' || row.status === 'error' ? row.status : 'pending';
  return {
    id,
    name: typeof row.name === 'string' && row.name ? row.name : 'document',
    mimeType: typeof row.mimeType === 'string' ? row.mimeType : '',
    pageCount: typeof row.pageCount === 'number' ? row.pageCount : 1,
    truncatedFromPages:
      typeof row.truncatedFromPages === 'number' ? row.truncatedFromPages : 0,
    mode,
    status,
    errorMessage: typeof row.errorMessage === 'string' ? row.errorMessage : '',
    latencyMs: typeof row.latencyMs === 'number' ? row.latencyMs : 0,
    createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
    updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : 0,
    results: parseResults(row.pagesJson),
  };
}

export interface CreateDocumentLibraryOptions {
  useIndexedDb?: boolean;
  dbName?: string;
  blobStore?: PageBlobStore;
  now?: () => number;
}

export function createDocumentLibrary(
  options: CreateDocumentLibraryOptions = {},
): DocumentLibrary {
  const store = createStore();
  const useIdb =
    options.useIndexedDb ?? (typeof indexedDB !== 'undefined');
  const blobStore: PageBlobStore =
    options.blobStore ??
    (useIdb ? createIdbPageBlobStore() : createMemoryPageBlobStore());
  const now = options.now ?? Date.now;
  const dbName = options.dbName ?? TINYBASE_DB_NAME;

  let persister: IndexedDbPersister | null = null;
  let initialized = false;
  let seq = 0;

  async function flush(): Promise<void> {
    if (persister) {
      await persister.save();
    }
  }

  function listDocuments(): StoredDocument[] {
    const table = store.getTable('documents');
    return Object.entries(table)
      .map(([id, row]) => rowToDocument(id, row as Record<string, unknown>))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  function getDocument(docId: string): StoredDocument | null {
    if (!store.hasRow('documents', docId)) return null;
    const row = store.getRow('documents', docId);
    return rowToDocument(docId, row as Record<string, unknown>);
  }

  function getActiveDocId(): string | null {
    const val = store.getValue('activeDocId');
    if (typeof val !== 'string' || !val) return null;
    return store.hasRow('documents', val) ? val : null;
  }

  return {
    store,

    async init() {
      if (initialized) return;
      initialized = true;
      if (useIdb && typeof indexedDB !== 'undefined') {
        try {
          persister = createIndexedDbPersister(store, dbName);
          await persister.load();
          await persister.startAutoSave();
        } catch {
          // Keep in-memory TinyBase store functional if IndexedDB is blocked.
          persister = null;
        }
      }
    },

    listDocuments,
    getDocument,
    getActiveDocId,

    async setActiveDocId(docId) {
      if (docId && store.hasRow('documents', docId)) {
        store.setValue('activeDocId', docId);
      } else {
        store.delValue('activeDocId');
      }
      await flush();
    },

    async addDocument({ name, mimeType, pages, truncatedFromPages, mode }) {
      const ts = now();
      seq += 1;
      const id = `doc_${ts}_${seq}_${Math.random().toString(36).slice(2, 6)}`;
      await blobStore.putPages(id, pages);

      store.setRow('documents', id, {
        name: name || 'document',
        mimeType: mimeType || '',
        pageCount: pages.length,
        truncatedFromPages: truncatedFromPages ?? 0,
        mode,
        status: 'pending',
        errorMessage: '',
        latencyMs: 0,
        createdAt: ts,
        updatedAt: ts,
        pagesJson: '[]',
      });
      store.setValue('activeDocId', id);
      await flush();
      return getDocument(id)!;
    },

    async updateDocumentMode(docId, mode) {
      if (!store.hasRow('documents', docId)) return;
      store.setCell('documents', docId, 'mode', mode);
      store.setCell('documents', docId, 'updatedAt', now());
      await flush();
    },

    async saveDocumentResults(docId, { mode, status, results, latencyMs, errorMessage }) {
      if (!store.hasRow('documents', docId)) return;
      store.setPartialRow('documents', docId, {
        mode,
        status,
        latencyMs,
        errorMessage: errorMessage ?? '',
        updatedAt: now(),
        pagesJson: JSON.stringify(results),
      });
      await flush();
    },

    async loadDocumentPages(docId) {
      const doc = getDocument(docId);
      if (!doc) return [];
      const blobs = await blobStore.getPages(docId, doc.pageCount);
      return blobs.map((b) => ({
        pageNumber: b.pageNumber,
        jpegBytes: b.jpegBytes,
        width: b.width,
        height: b.height,
        previewUrl:
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(new Blob([b.jpegBytes], { type: 'image/jpeg' }))
            : '',
      }));
    },

    async deleteDocument(docId) {
      const doc = getDocument(docId);
      if (!doc) return;
      await blobStore.deleteDocPages(docId, doc.pageCount);
      store.delRow('documents', docId);
      if (store.getValue('activeDocId') === docId) {
        const remaining = listDocuments();
        if (remaining.length > 0) {
          store.setValue('activeDocId', remaining[0]!.id);
        } else {
          store.delValue('activeDocId');
        }
      }
      await flush();
    },

    async clearAll() {
      await blobStore.clearAll();
      store.delTable('documents');
      store.delValue('activeDocId');
      await flush();
    },

    subscribe(listener) {
      const tid = store.addTableListener('documents', () => listener());
      const vid = store.addValueListener('activeDocId', () => listener());
      return () => {
        store.delListener(tid);
        store.delListener(vid);
      };
    },

    async destroy() {
      initialized = false;
      if (persister) {
        await persister.destroy();
        persister = null;
      }
    },
  };
}
