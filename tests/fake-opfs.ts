/**
 * Faithful in-memory OPFS directory/file implementation for testing resumable
 * createWritable({ keepExistingData }), seek(), write(), close(), and reload persistence.
 */

import type {
  OpfsDirectoryLike,
  OpfsFileHandleLike,
  OpfsWritableLike,
} from '../src/lib/opfs-store.ts';

class FakeOpfsFileHandle implements OpfsFileHandleLike {
  private bytes: Uint8Array;
  readonly name: string;

  constructor(name: string, initial = new Uint8Array(0)) {
    this.name = name;
    this.bytes = initial;
  }

  async getFile(): Promise<File> {
    const copy = this.bytes.slice();
    return new File([copy.buffer], this.name, {
      type: 'application/octet-stream',
    });
  }

  async createWritable(options?: {
    keepExistingData?: boolean;
  }): Promise<OpfsWritableLike> {
    let working = options?.keepExistingData
      ? this.bytes.slice()
      : new Uint8Array(0);
    let cursor = 0;

    return {
      seek: async (position: number) => {
        cursor = position;
      },
      write: async (data: Uint8Array | string | Blob) => {
        let chunk: Uint8Array;
        if (typeof data === 'string') {
          chunk = new TextEncoder().encode(data);
        } else if (data instanceof Blob) {
          chunk = new Uint8Array(await data.arrayBuffer());
        } else {
          chunk = data;
        }
        const needed = cursor + chunk.byteLength;
        if (needed > working.byteLength) {
          const grown = new Uint8Array(needed);
          grown.set(working, 0);
          working = grown;
        }
        working.set(chunk, cursor);
        cursor += chunk.byteLength;
      },
      close: async () => {
        this.bytes = working.slice();
      },
    };
  }
}

export class FakeOpfsDirectory implements OpfsDirectoryLike {
  private readonly dirs = new Map<string, FakeOpfsDirectory>();
  private readonly files = new Map<string, FakeOpfsFileHandle>();

  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<OpfsDirectoryLike> {
    let dir = this.dirs.get(name);
    if (!dir) {
      if (!options?.create) throw new DOMException('NotFoundError', 'NotFoundError');
      dir = new FakeOpfsDirectory();
      this.dirs.set(name, dir);
    }
    return dir;
  }

  async getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<OpfsFileHandleLike> {
    let file = this.files.get(name);
    if (!file) {
      if (!options?.create) throw new DOMException('NotFoundError', 'NotFoundError');
      file = new FakeOpfsFileHandle(name);
      this.files.set(name, file);
    }
    return file;
  }

  async removeEntry(name: string): Promise<void> {
    this.files.delete(name);
    this.dirs.delete(name);
  }
}
