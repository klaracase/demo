/**
 * In-browser multimodal inference wrapper around @wllama/wllama@4.0.0.
 *
 * Uses strictly self-hosted WASM binaries (/wasm/wllama.wasm and /wasm/wllama-compat.wasm),
 * loads [modelBlob, mmprojBlob] directly from OPFS/IndexedDB, and runs streaming
 * multimodal OCR with temperature=0 and thinking disabled.
 */

import { CacheManager, Wllama } from '@wllama/wllama';
import type { ModelStore } from './opfs-store.ts';
import { JSON_EXTRACTION_PROMPT, MARKDOWN_OCR_PROMPT } from './prompts.ts';

/**
 * Minimal no-op StorageBackend so `new Wllama(...)` never fails with
 * "No supported storage backend found" in non-secure contexts (plain HTTP
 * tailnet previews where `caches` / OPFS are unavailable). Model persistence
 * and resumable Range downloads are handled by our own `opfs-store.ts`
 * (OPFS + IndexedDB), and blobs are passed directly into `w.loadModel(blobs)`.
 */
const NOOP_STORAGE_BACKEND = {
  isSupported: () => true,
  read: async () => null,
  write: async () => {},
  getSize: async () => -1,
  list: async () => [],
  delete: async () => {},
};

export type OcrMode = 'json' | 'markdown';
export type OcrRuntimeKind = 'webgpu' | 'wasm-mt' | 'wasm-st';

export interface OcrProgressUpdate {
  stage: 'encoding' | 'generating';
  promptProcessed?: number;
  promptTotal?: number;
  tokensGenerated?: number;
}

export interface OcrRuntime {
  isLoaded(): boolean;
  isMultithread(): boolean;
  getRuntimeKind(): OcrRuntimeKind;
  ensureLoaded(store: ModelStore, onStatus?: (phase: 'loading_model') => void): Promise<void>;
  extractPage(options: {
    jpegBytes: ArrayBuffer;
    mode: OcrMode;
    signal?: AbortSignal;
    onToken?: (accumulatedText: string) => void;
    onProgress?: (update: OcrProgressUpdate) => void;
  }): Promise<{ rawText: string; latencyMs: number }>;
  unload(): Promise<void>;
}

async function hasUsableWebGpu(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  try {
    return (await gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

export async function detectBrowserRuntimeKind(): Promise<OcrRuntimeKind> {
  if (await hasUsableWebGpu()) return 'webgpu';
  if (
    typeof self !== 'undefined' &&
    self.crossOriginIsolated &&
    typeof SharedArrayBuffer !== 'undefined'
  ) {
    return 'wasm-mt';
  }
  return 'wasm-st';
}

export function createWllamaRuntime(): OcrRuntime {
  let instance: Wllama | null = null;
  let loadPromise: Promise<void> | null = null;
  let usedWebGpu = false;

  return {
    isLoaded() {
      return Boolean(instance?.isModelLoaded());
    },

    isMultithread() {
      return Boolean(instance?.isModelLoaded() && instance.isMultithread());
    },

    getRuntimeKind(): OcrRuntimeKind {
      if (instance?.isModelLoaded()) {
        if (usedWebGpu) return 'webgpu';
        return instance.isMultithread() ? 'wasm-mt' : 'wasm-st';
      }
      if (
        typeof self !== 'undefined' &&
        self.crossOriginIsolated &&
        typeof SharedArrayBuffer !== 'undefined'
      ) {
        return 'wasm-mt';
      }
      return 'wasm-st';
    },

    async ensureLoaded(store, onStatus) {
      if (instance?.isModelLoaded()) return;
      if (loadPromise) return loadPromise;

      loadPromise = (async () => {
        onStatus?.('loading_model');
        const blobs = await store.openModelBlobs();
        const debugLogs =
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('debug') === '1';

        const w = new Wllama(
          { default: '/wasm/wllama.wasm' },
          {
            suppressNativeLog: !debugLogs,
            allowOffline: true,
            cacheManager: new CacheManager([NOOP_STORAGE_BACKEND]),
          },
        );
        // Self-hosted compat binary for Safari/older browsers: zero third-party CDN calls.
        w.setCompat({ wasm: '/wasm/wllama-compat.wasm' });

        const threads =
          typeof navigator !== 'undefined' && navigator.hardwareConcurrency
            ? Math.max(1, Math.min(8, navigator.hardwareConcurrency - 1))
            : 4;
        const useWebGpu = w.isSupportWebGPU() && (await hasUsableWebGpu());
        const isMultiThreadCapable =
          typeof self !== 'undefined' &&
          self.crossOriginIsolated &&
          typeof SharedArrayBuffer !== 'undefined';
        const imageMaxTokens = useWebGpu
          ? 1024
          : isMultiThreadCapable
            ? 512
            : 384;

        await w.loadModel(blobs, {
          n_ctx: 2560,
          n_batch: 1024,
          n_ubatch: 512,
          n_parallel: 1,
          n_threads: threads,
          // Enable Flash Attention + Q8_0 KV cache to cut prefill latency and memory bandwidth.
          flash_attn: true,
          cache_type_k: 'q8_0',
          cache_type_v: 'q8_0',
          // Use WebGPU automatically when available; fall back cleanly to multi-threaded CPU SIMD WASM.
          n_gpu_layers: useWebGpu ? 99 : 0,
          mmproj_offload: useWebGpu,
          // Adaptive visual token budget: sharp 1024 on WebGPU, fast 512 on MT-WASM, lean 384 on ST-WASM.
          image_max_tokens: imageMaxTokens,
          reasoning: false,
          warmup: false,
          default_template_kwargs: { enable_thinking: false },
        });

        if (!w.supportInputModality('image')) {
          await w.exit();
          throw new Error('Loaded model does not expose image input modality (mmproj missing).');
        }
        usedWebGpu = useWebGpu;
        instance = w;
      })();

      try {
        await loadPromise;
      } finally {
        loadPromise = null;
      }
    },

    async extractPage({ jpegBytes, mode, signal, onToken, onProgress }) {
      if (!instance || !instance.isModelLoaded()) {
        throw new Error('Model is not loaded yet.');
      }

      const prompt = mode === 'markdown' ? MARKDOWN_OCR_PROMPT : JSON_EXTRACTION_PROMPT;
      const t0 = performance.now();
      let accumulated = '';
      let tokensGenerated = 0;

      onProgress?.({ stage: 'encoding' });

      const stream = await instance.createChatCompletion({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', data: jpegBytes },
              { type: 'text', text: prompt },
            ],
          },
        ],
        temperature: 0.0,
        top_p: 1.0,
        max_tokens: 1536,
        stream: true,
        return_progress: true,
        abortSignal: signal,
        chat_template_kwargs: { enable_thinking: false },
      });

      for await (const chunk of stream) {
        if (chunk.prompt_progress) {
          onProgress?.({
            stage: 'encoding',
            promptProcessed: chunk.prompt_progress.processed,
            promptTotal: chunk.prompt_progress.total,
          });
        }
        const piece = chunk.choices?.[0]?.delta?.content ?? '';
        if (piece) {
          accumulated += piece;
          tokensGenerated += 1;
          onProgress?.({ stage: 'generating', tokensGenerated });
          onToken?.(accumulated);
        }
      }

      const latencyMs = Math.round(performance.now() - t0);
      return { rawText: accumulated.trim(), latencyMs };
    },

    async unload() {
      if (instance) {
        try {
          await instance.exit();
        } finally {
          instance = null;
          usedWebGpu = false;
        }
      }
    },
  };
}
