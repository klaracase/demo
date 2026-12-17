/**
 * Client-side PDF visual text extraction & page-1 canvas rendering via `pdfjs-dist`.
 *
 * 100% browser RAM:
 * - Always clones the input buffer (`pdfBytes.slice()`) before passing to PDF.js so
 *   PDF.js worker transfer never detaches the caller's `Uint8Array` needed by WASM.
 * - Extracts full visual text across all pages with line preservation for accurate
 *   IBAN & gross-amount cross-checking against embedded ZUGFeRD XML.
 * - Renders page 1 onto an offscreen canvas so the UI can paint it crisply onto the
 *   side-by-side preview `<canvas>`.
 */

export interface PdfVisualInspection {
  visualText: string;
  pageCount: number;
  previewCanvas: HTMLCanvasElement | null;
  previewWidth: number;
  previewHeight: number;
}

export type PdfInspector = (pdfBytes: Uint8Array) => Promise<PdfVisualInspection>;

const PREVIEW_TARGET_WIDTH = 960;

interface TextContentItemLike {
  str?: string;
  width?: number;
  hasEOL?: boolean;
  transform?: number[];
}

export function assemblePageText(items: readonly unknown[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;
  let lastEndX: number | null = null;

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as TextContentItemLike;
    const str = typeof item.str === 'string' ? item.str : '';
    const tr = Array.isArray(item.transform) ? item.transform : null;
    const x = tr && typeof tr[4] === 'number' ? tr[4] : null;
    const y = tr && typeof tr[5] === 'number' ? tr[5] : null;
    const fontHeight =
      tr && typeof tr[0] === 'number' && typeof tr[3] === 'number'
        ? Math.max(Math.abs(tr[0]), Math.abs(tr[3]), 6)
        : 10;

    if (y !== null && lastY !== null && Math.abs(y - lastY) > 2.5) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastEndX = null;
    }

    if (str) {
      const needsSpace =
        currentLine.length > 0 &&
        !currentLine.endsWith(' ') &&
        !str.startsWith(' ') &&
        (x === null || lastEndX === null || x - lastEndX > fontHeight * 0.18);
      if (needsSpace) {
        currentLine += ' ';
      }
      currentLine += str;
      if (x !== null) {
        lastEndX = x + (typeof item.width === 'number' ? item.width : 0);
      }
    }

    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
      lastEndX = null;
    } else if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join('\n');
}

export async function inspectPdfInBrowser(
  pdfBytes: Uint8Array,
): Promise<PdfVisualInspection> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

  // Clone buffer before handing to PDF.js worker so caller's bytes stay intact for WASM.
  const loadingTask = pdfjs.getDocument({ data: pdfBytes.slice() });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    const pageTexts: string[] = [];
    let previewCanvas: HTMLCanvasElement | null = null;
    let previewWidth = 0;
    let previewHeight = 0;

    for (let p = 1; p <= pageCount; p++) {
      const page = await pdf.getPage(p);
      try {
        const textContent = await page.getTextContent();
        const text = assemblePageText(textContent.items as unknown[]);
        if (text) pageTexts.push(text);

        if (p === 1 && typeof document !== 'undefined') {
          const baseViewport = page.getViewport({ scale: 1 });
          const scale =
            baseViewport.width > 0
              ? Math.min(2.2, Math.max(1.2, PREVIEW_TARGET_WIDTH / baseViewport.width))
              : 1.5;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({
              canvas,
              canvasContext: ctx,
              viewport,
            }).promise;
            previewCanvas = canvas;
            previewWidth = canvas.width;
            previewHeight = canvas.height;
          }
        }
      } finally {
        page.cleanup();
      }
    }

    return {
      visualText: pageTexts.join('\n\n'),
      pageCount,
      previewCanvas,
      previewWidth,
      previewHeight,
    };
  } finally {
    await pdf.destroy();
  }
}
