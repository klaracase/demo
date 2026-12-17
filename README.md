# demo.klaracase.de

Multi-demo browser-local WebAssembly hub and offline PWA for `klaracase`. Every tool runs 100% locally in your browser with zero server-side processing and zero document uploads.

## Included Browser Demos

1. **E-Rechnung & ZUGFeRD-Prüfer (`/erechnung`, `/en/erechnung`, aliases `/zugferd`, `/en/zugferd`)**
   - Powered by `klaracase-erechnung` (pure Rust compiled to WebAssembly, `<2 ms` deterministic screening).
   - Validates ZUGFeRD / Factur-X (CII) and XRechnung (CII & UBL 2.1) against 8 core EN 16931 rules (BT-1, BT-2, BT-27, BR-CO-15, BR-CO-13, BR-CO-10, BT-84 IBAN Mod-97, BR-DE-15; fast screening that does not replace the full 200+ rule KoSIT Schematron validator).
   - **XML-vs-PDF Consistency Check:** Extracts visual text from hybrid PDFs via `pdfjs-dist` (with pure-Rust fallback) and compares visible PDF fields against the embedded XML (IBAN, gross, net, VAT, currency, invoice number, issue date, VAT ID; BMF 15.10.2024, Rn. 31–32), surfacing `VISUAL_*_MISMATCH` alerts side-by-side with a rendered Page 1 preview. Cannot detect a forged document where both layers were altered identically; legitimate attachment differences can occur on construction/final invoices (BMF 15.10.2026, Rn. 4 & 14).
   - Ships with 3 built-in synthetic test samples (`fake-iban-tampered-zugferd.pdf`, `valid-zugferd-invoice.pdf`, `xrechnung-ubl.xml`), a 1-click download CTA to test the synthetic Fake-IBAN PDF inside your own ERP, and Service Worker caching for full Airplane Mode operation.
   - Licensed under **AGPLv3 + Commercial OEM Dual License** ([github.com/klaracase/klaracase-erechnung](https://github.com/klaracase/klaracase-erechnung)).

2. **Beleg OCR 0.8B (`/ocr`, `/en/ocr`)**
   - Powered by `klaracase/beleg-ocr-0.8b` (Apache-2.0, `711 MiB` local vision model) running on `@wllama/wllama@4.0.0` (`llama.cpp` WebAssembly with `qwen35` + `qwen3vl_merger` projector support) and client-side `pdfjs-dist` PDF rendering.
   - Extracts structured German accounting JSON or clean Markdown from invoices, Sparkasse S/H bank statements, hospitality receipts, and payroll slips.
   - Resumable HTTP `Range` (`206 Partial Content`) download directly into browser OPFS (with IndexedDB fallback), supporting Pause, Resume across reloads, Cancel, Delete, and streaming SHA-256 verification.

## Architecture

- **Installable Offline PWA:** Includes `manifest.webmanifest`, icons, iOS meta tags, and a Service Worker (`sw.js`) caching the app shell, E-Rechnung WASM binary/glue, PDF.js worker, and synthetic sample invoices for offline launch (never touching OPFS OCR weights).
- **Minimal COOP/COEP Range Server (`server/server.mjs`):** Serves built static assets, SPA routes (`/`, `/en`, `/ocr`, `/en/ocr`, `/erechnung`, `/en/erechnung`, `/zugferd`, `/en/zugferd`), `/healthcheck`, `/config.json`, `/api/analytics/event` (strict content-free allowlist relay), and `/models/*.gguf` with RFC 9110 `Range` support, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, and strict CSP (`script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'`) with zero third-party CDNs.

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
```

To serve local OCR model weights for end-to-end testing:

```bash
MODEL_DIR=/path/to/gguf-dir PORT=3800 node server/server.mjs
```

Configure `MODEL_BASE_URL` to serve weights from Hugging Face, R2, or S3 in production (default `/models`).

## Deployment

- Multi-stage [Dockerfile](Dockerfile) (`node:24-alpine`, `tini` PID 1, non-root user `demo`).
- Example container service definition in [docs/bay.toml.example](docs/bay.toml.example) (`256m` RAM, `1` CPU, port `3800`).

## License

- **Application & Server Code (`src/`, `server/`):** Licensed under the **MIT License** ([LICENSE](LICENSE)), Copyright (c) 2026 SPARQ VENTURES UG.
- **E-Rechnung Rust/WASM Engine (`public/erechnung-wasm/`):** `klaracase-erechnung` is dual-licensed under **AGPLv3 + Commercial OEM** ([github.com/klaracase/klaracase-erechnung](https://github.com/klaracase/klaracase-erechnung)).
- **Beleg OCR Model Weights:** `klaracase/beleg-ocr-0.8b` weights, schema, and prompts are licensed separately under **Apache-2.0** ([github.com/klaracase/beleg-ocr](https://github.com/klaracase/beleg-ocr)).
