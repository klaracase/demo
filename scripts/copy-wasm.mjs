#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const copies = [
  [
    'node_modules/@wllama/wllama/esm/wasm/wllama.wasm',
    'public/wasm/wllama.wasm',
  ],
  [
    'node_modules/@wllama/wllama-compat/wasm/wllama.wasm',
    'public/wasm/wllama-compat.wasm',
  ],
  [
    'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    'public/pdfjs/pdf.worker.min.mjs',
  ],
];

for (const [srcRel, destRel] of copies) {
  const src = resolve(root, srcRel);
  const dest = resolve(root, destRel);
  if (!existsSync(src)) {
    throw new Error(`Missing runtime asset: ${srcRel}`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log(`Copied ${srcRel} -> ${destRel}`);
}
