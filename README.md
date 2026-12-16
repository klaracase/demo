# demo.klaracase.de

Open-source companion PWA and demo hub for `klaracase/beleg-ocr-0.8b` (Apache-2.0, 711 MiB GGUF).

## Architecture

- **100% browser-local OCR:** Powered by `@wllama/wllama@4.0.0` (compiled `llama.cpp` WebAssembly with `qwen35` + `qwen3vl_merger` multimodal projector support) and client-side `pdfjs-dist` PDF rendering. Zero server-side inference and zero document uploads.
- **Resumable OPFS Model Storage:** Downloads `klaracase-beleg-ocr-0.8b-Q4_K_M.gguf` (515 MiB) and `mmproj-klaracase-beleg-ocr-0.8b-F16.gguf` (196 MiB) using HTTP `Range` (`206 Partial Content`) directly into browser OPFS (with IndexedDB fallback on non-secure HTTP preview). Supports Pause, Resume across page reloads, Cancel, Delete, and streaming SHA-256 verification.
- **Installable Offline PWA:** Includes `manifest.webmanifest`, icons, iOS meta tags, and a Service Worker (`sw.js`) caching the app shell for offline launch (never touching OPFS weights). No automatic install banners: a subtle footer button triggers installation on demand.
- **Minimal COOP/COEP Range Server (`server/server.mjs`):** Serves built static assets, SPA routes (`/`, `/en`, `/ocr`, `/en/ocr`), `/healthcheck`, `/config.json`, and `/models/*.gguf` with RFC 9110 `Range` support, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, and strict CSP with zero third-party CDNs.

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
```

To serve local model weights for end-to-end testing:

```bash
MODEL_DIR=/path/to/gguf-dir PORT=3800 node server/server.mjs
```

Configure `MODEL_BASE_URL` to serve weights from Hugging Face, R2, or S3 in production (default `/models`).

## Deployment

- Multi-stage [Dockerfile](Dockerfile) (`node:24-alpine`, `tini` PID 1, non-root user `demo`).
- Example container service definition in [docs/bay.toml.example](docs/bay.toml.example) (`256m` RAM, `1` CPU, port `3800`).

## License

- **Application & Server Code:** Licensed under the **MIT License** ([LICENSE](LICENSE)), Copyright (c) 2026 SPARQ VENTURES UG.
- **Model Weights:** `klaracase/beleg-ocr-0.8b` weights, schema, and prompts are licensed separately under **Apache-2.0** ([github.com/klaracase/beleg-ocr](https://github.com/klaracase/beleg-ocr)).
