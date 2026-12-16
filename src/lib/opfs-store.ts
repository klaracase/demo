/**
 * Persistent local storage for model weights (711 MiB).
 *
 * Primary backend: Origin Private File System (OPFS) via `navigator.storage.getDirectory()`.
 * Supports resumable appends via `createWritable({ keepExistingData: true })`, zero-copy
 * `File` handles for wllama, and streaming 4 MiB slice SHA-256 verification.
 *
 * Fallback backend: IndexedDB chunked storage (used only when OPFS is unavailable, e.g.
 * plain HTTP tailnet preview on non-localhost hostnames).
 */

import { MODEL_FILES, MODEL_VERSION, type PinnedModelFile } from './model-manifest.ts';
import { hashBlobStreaming } from './sha256.ts';

const OPFS_DIR_NAME = 'klaracase-beleg-ocr-v10';
const META_FILE_NAME = 'meta.json';
const IDB_NAME = 'klaracase-beleg-ocr-v10';
const IDB_VERSION = 1;
const IDB_CHUNK_SIZE = 4 * 1024 * 1024;

export interface FileVerificationRecord {
  size: number;
  sha256: string;
  verified: boolean;
}

export interface StoredBundleMeta {
  version: string;
  files: Record<string, FileVerificationRecord>;
}

export interface BundleStorageStatus {
  backend: 'opfs' | 'indexeddb' | 'unavailable';
  totalBytes: number;
  storedBytes: number;
  ready: boolean;
  partial: boolean;
  perFileBytes: Record<string, number>;
  perFileVerified: Record<string, boolean>;
}

export interface ResumableWriter {
  readonly offset: number;
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface ModelStore {
  readonly backend: 'opfs' | 'indexeddb' | 'unavailable';
  getStatus(files?: readonly PinnedModelFile[]): Promise<BundleStorageStatus>;
  getFileSize(name: string): Promise<number>;
  openWriter(file: PinnedModelFile): Promise<ResumableWriter>;
  verifyFile(
    file: PinnedModelFile,
    onProgress?: (hashedBytes: number, totalBytes: number) => void,
    signal?: AbortSignal,
  ): Promise<boolean>;
  openModelBlobs(files?: readonly PinnedModelFile[]): Promise<Blob[]>;
  deleteFile(name: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export interface OpfsWritableLike {
  seek(position: number): Promise<void>;
  write(data: Uint8Array | string | Blob): Promise<void>;
  close(): Promise<void>;
}

export interface OpfsFileHandleLike {
  getFile(): Promise<File>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<OpfsWritableLike>;
}

export interface OpfsDirectoryLike {
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<OpfsDirectoryLike>;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<OpfsFileHandleLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
}

export function createOpfsModelStore(
  getRoot: () => Promise<OpfsDirectoryLike>,
  hashBlob: typeof hashBlobStreaming = hashBlobStreaming,
): ModelStore {
  async function getDir(): Promise<OpfsDirectoryLike> {
    const root = await getRoot();
    return root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  }

  async function readMeta(): Promise<StoredBundleMeta> {
    try {
      const dir = await getDir();
      const handle = await dir.getFileHandle(META_FILE_NAME, { create: false });
      const file = await handle.getFile();
      const parsed = JSON.parse(await file.text()) as StoredBundleMeta;
      if (parsed && parsed.version === MODEL_VERSION && parsed.files) {
        return parsed;
      }
    } catch {
      // Missing or corrupted meta resets cleanly.
    }
    return { version: MODEL_VERSION, files: {} };
  }

  async function writeMeta(meta: StoredBundleMeta): Promise<void> {
    const dir = await getDir();
    const handle = await dir.getFileHandle(META_FILE_NAME, { create: true });
    const writable = await handle.createWritable({ keepExistingData: false });
    await writable.write(JSON.stringify(meta));
    await writable.close();
  }

  async function getFileSize(name: string): Promise<number> {
    try {
      const dir = await getDir();
      const handle = await dir.getFileHandle(name, { create: false });
      const file = await handle.getFile();
      return file.size;
    } catch {
      return 0;
    }
  }

  return {
    backend: 'opfs',

    async getStatus(files = MODEL_FILES): Promise<BundleStorageStatus> {
      const meta = await readMeta();
      let storedBytes = 0;
      let totalBytes = 0;
      let allReady = true;
      const perFileBytes: Record<string, number> = {};
      const perFileVerified: Record<string, boolean> = {};

      for (const pinned of files) {
        totalBytes += pinned.size;
        const size = Math.min(await getFileSize(pinned.name), pinned.size);
        perFileBytes[pinned.name] = size;
        storedBytes += size;
        const rec = meta.files[pinned.name];
        const isVerified =
          Boolean(rec?.verified) &&
          rec?.sha256 === pinned.sha256 &&
          rec?.size === pinned.size &&
          size === pinned.size;
        perFileVerified[pinned.name] = isVerified;
        if (!isVerified) {
          allReady = false;
        }
      }

      return {
        backend: 'opfs',
        totalBytes,
        storedBytes,
        ready: allReady && files.length > 0,
        partial: !allReady && storedBytes > 0,
        perFileBytes,
        perFileVerified,
      };
    },

    getFileSize,

    async openWriter(file: PinnedModelFile): Promise<ResumableWriter> {
      const dir = await getDir();
      const handle = await dir.getFileHandle(file.name, { create: true });
      const existing = await handle.getFile();
      let offset = existing.size;

      // Guard against oversized/corrupted partial file from another version.
      if (offset > file.size) {
        await dir.removeEntry(file.name);
        offset = 0;
      }

      const freshHandle = await dir.getFileHandle(file.name, { create: true });
      const writable = await freshHandle.createWritable({
        keepExistingData: offset > 0,
      });
      if (offset > 0) {
        await writable.seek(offset);
      }

      let closed = false;
      return {
        get offset() {
          return offset;
        },
        async write(chunk: Uint8Array) {
          if (closed) throw new Error('Writer already closed');
          await writable.write(chunk);
          offset += chunk.byteLength;
        },
        async close() {
          if (closed) return;
          closed = true;
          await writable.close();
        },
      };
    },

    async verifyFile(file, onProgress, signal): Promise<boolean> {
      const dir = await getDir();
      const handle = await dir.getFileHandle(file.name, { create: false });
      const stored = await handle.getFile();
      if (stored.size !== file.size) {
        return false;
      }
      const digest = await hashBlob(stored, onProgress, signal);
      if (digest !== file.sha256) {
        await this.deleteFile(file.name);
        return false;
      }
      const meta = await readMeta();
      meta.files[file.name] = {
        size: file.size,
        sha256: file.sha256,
        verified: true,
      };
      await writeMeta(meta);
      return true;
    },

    async openModelBlobs(files = MODEL_FILES): Promise<Blob[]> {
      const dir = await getDir();
      const blobs: Blob[] = [];
      for (const pinned of files) {
        const handle = await dir.getFileHandle(pinned.name, { create: false });
        blobs.push(await handle.getFile());
      }
      return blobs;
    },

    async deleteFile(name: string): Promise<void> {
      const dir = await getDir();
      try {
        await dir.removeEntry(name);
      } catch {
        // Ignore if file already absent.
      }
      const meta = await readMeta();
      delete meta.files[name];
      await writeMeta(meta);
    },

    async deleteAll(): Promise<void> {
      const root = await getRoot();
      try {
        await root.removeEntry(OPFS_DIR_NAME, { recursive: true });
      } catch {
        // Ignore if directory already absent.
      }
    },
  };
}

/**
 * IndexedDB fallback store used only when OPFS is unavailable (e.g., plain HTTP LAN preview).
 */
export function createIdbModelStore(
  hashBlob: typeof hashBlobStreaming = hashBlobStreaming,
): ModelStore {
  function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('chunks')) {
          db.createObjectStore('chunks', { keyPath: ['name', 'index'] });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'name' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    });
  }

  async function readMetaRecord(
    name: string,
  ): Promise<{ name: string; size: number; chunksDone: number; sha256: string; verified: boolean } | null> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(name);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async function writeMetaRecord(rec: {
    name: string;
    size: number;
    chunksDone: number;
    sha256: string;
    verified: boolean;
  }): Promise<void> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function putChunk(
    name: string,
    index: number,
    bytes: Uint8Array,
    totalWritten: number,
    sha256: string,
  ): Promise<void> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['chunks', 'meta'], 'readwrite');
      tx.objectStore('chunks').put({ name, index, bytes });
      tx.objectStore('meta').put({
        name,
        size: totalWritten,
        chunksDone: index + 1,
        sha256,
        verified: false,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadBlob(name: string): Promise<Blob> {
    const db = await openDb();
    const rec = await readMetaRecord(name);
    if (!rec) throw new Error(`Missing stored file: ${name}`);
    const parts: BlobPart[] = [];
    for (let i = 0; i < rec.chunksDone; i++) {
      const chunk = await new Promise<Uint8Array | undefined>((resolve, reject) => {
        const tx = db.transaction('chunks', 'readonly');
        const req = tx.objectStore('chunks').get([name, i]);
        req.onsuccess = () => resolve(req.result?.bytes);
        req.onerror = () => reject(req.error);
      });
      if (!chunk) throw new Error(`Missing chunk ${i} for ${name}`);
      parts.push(chunk.slice().buffer);
    }
    return new Blob(parts, { type: 'application/octet-stream' });
  }

  return {
    backend: 'indexeddb',

    async getStatus(files = MODEL_FILES): Promise<BundleStorageStatus> {
      let storedBytes = 0;
      let totalBytes = 0;
      let allReady = true;
      const perFileBytes: Record<string, number> = {};
      const perFileVerified: Record<string, boolean> = {};

      for (const pinned of files) {
        totalBytes += pinned.size;
        const rec = await readMetaRecord(pinned.name);
        const size = Math.min(rec?.size ?? 0, pinned.size);
        perFileBytes[pinned.name] = size;
        storedBytes += size;
        const verified =
          Boolean(rec?.verified) &&
          rec?.sha256 === pinned.sha256 &&
          size === pinned.size;
        perFileVerified[pinned.name] = verified;
        if (!verified) allReady = false;
      }

      return {
        backend: 'indexeddb',
        totalBytes,
        storedBytes,
        ready: allReady && files.length > 0,
        partial: !allReady && storedBytes > 0,
        perFileBytes,
        perFileVerified,
      };
    },

    async getFileSize(name: string): Promise<number> {
      const rec = await readMetaRecord(name);
      return rec?.size ?? 0;
    },

    async openWriter(file: PinnedModelFile): Promise<ResumableWriter> {
      const rec = await readMetaRecord(file.name);
      let chunkIdx = rec?.chunksDone ?? 0;
      let offset = rec?.size ?? 0;
      if (offset > file.size) {
        await this.deleteFile(file.name);
        chunkIdx = 0;
        offset = 0;
      }

      let pending = new Uint8Array(0);
      const flushChunk = async (bytes: Uint8Array) => {
        offset += bytes.byteLength;
        await putChunk(file.name, chunkIdx, bytes, offset, file.sha256);
        chunkIdx += 1;
      };

      return {
        get offset() {
          return offset;
        },
        async write(chunk: Uint8Array) {
          const combined = new Uint8Array(pending.byteLength + chunk.byteLength);
          combined.set(pending, 0);
          combined.set(chunk, pending.byteLength);
          let pos = 0;
          while (pos + IDB_CHUNK_SIZE <= combined.byteLength) {
            await flushChunk(combined.slice(pos, pos + IDB_CHUNK_SIZE));
            pos += IDB_CHUNK_SIZE;
          }
          pending = combined.slice(pos);
        },
        async close() {
          if (pending.byteLength > 0) {
            await flushChunk(pending);
            pending = new Uint8Array(0);
          }
        },
      };
    },

    async verifyFile(file, onProgress, signal): Promise<boolean> {
      const rec = await readMetaRecord(file.name);
      if (!rec || rec.size !== file.size) return false;
      const blob = await loadBlob(file.name);
      const digest = await hashBlob(blob, onProgress, signal);
      if (digest !== file.sha256) {
        await this.deleteFile(file.name);
        return false;
      }
      await writeMetaRecord({ ...rec, sha256: file.sha256, verified: true });
      return true;
    },

    async openModelBlobs(files = MODEL_FILES): Promise<Blob[]> {
      const blobs: Blob[] = [];
      for (const pinned of files) {
        blobs.push(await loadBlob(pinned.name));
      }
      return blobs;
    },

    async deleteFile(name: string): Promise<void> {
      const db = await openDb();
      const rec = await readMetaRecord(name);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['chunks', 'meta'], 'readwrite');
        tx.objectStore('meta').delete(name);
        const count = rec?.chunksDone ?? 0;
        for (let i = 0; i < count; i++) {
          tx.objectStore('chunks').delete([name, i]);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },

    async deleteAll(): Promise<void> {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(IDB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    },
  };
}

export async function createBrowserModelStore(): Promise<ModelStore> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === 'function'
  ) {
    try {
      await navigator.storage.getDirectory();
      return createOpfsModelStore(
        () =>
          navigator.storage.getDirectory() as unknown as Promise<OpfsDirectoryLike>,
      );
    } catch {
      // Fall through to IndexedDB fallback when OPFS is blocked.
    }
  }
  if (typeof indexedDB !== 'undefined') {
    return createIdbModelStore();
  }
  throw new Error('No persistent browser storage (OPFS or IndexedDB) available.');
}
