/**
 * Client-side document preparation strictly in browser RAM.
 * Supports PNG, JPG, WebP (resized via Canvas) and PDF (rendered via pdfjs-dist at 150 DPI).
 */

export interface PreparedPage {
  pageNumber: number;
  previewUrl: string;
  jpegBytes: ArrayBuffer;
  width: number;
  height: number;
}

export const MAX_PDF_PAGES = 3;
export const MAX_INFERENCE_EDGE = 1280;
export const MAX_INFERENCE_EDGE_ST_WASM = 960;
export const PDF_RENDER_DPI = 150;

function effectiveMaxInferenceEdge(): number {
  const isIsolated =
    typeof self !== 'undefined' &&
    self.crossOriginIsolated &&
    typeof SharedArrayBuffer !== 'undefined';
  const hasGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  return isIsolated || hasGpu ? MAX_INFERENCE_EDGE : MAX_INFERENCE_EDGE_ST_WASM;
}

function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return blob.arrayBuffer();
}

function canvasToJpeg(
  canvas: HTMLCanvasElement,
  quality = 0.92,
): Promise<{ blob: Blob; buffer: ArrayBuffer }> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode page canvas as JPEG'));
          return;
        }
        resolve({ blob, buffer: await blobToArrayBuffer(blob) });
      },
      'image/jpeg',
      quality,
    );
  });
}

async function renderImageFile(file: File): Promise<PreparedPage[]> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image could not be decoded'));
      el.src = srcUrl;
    });

    const maxEdge = effectiveMaxInferenceEdge();
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const { blob, buffer } = await canvasToJpeg(canvas, 0.92);
    return [
      {
        pageNumber: 1,
        previewUrl: URL.createObjectURL(blob),
        jpegBytes: buffer,
        width: w,
        height: h,
      },
    ];
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

async function renderPdfFile(file: File): Promise<PreparedPage[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const pages: PreparedPage[] = [];
    const baseScale = PDF_RENDER_DPI / 72;

    for (let p = 1; p <= pageCount; p++) {
      const page = await pdf.getPage(p);
      const baseViewport = page.getViewport({ scale: baseScale });
      const maxEdge = effectiveMaxInferenceEdge();
      const longest = Math.max(baseViewport.width, baseViewport.height);
      const scale =
        longest > maxEdge
          ? baseScale * (maxEdge / longest)
          : baseScale;
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const { blob, buffer } = await canvasToJpeg(canvas, 0.92);
      pages.push({
        pageNumber: p,
        previewUrl: URL.createObjectURL(blob),
        jpegBytes: buffer,
        width: canvas.width,
        height: canvas.height,
      });
      page.cleanup();
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

export async function prepareDocumentInBrowser(
  file: File,
): Promise<{ pages: PreparedPage[]; truncatedFromPages: number | null }> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPdf =
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46;

  if (isPdf) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
    const data = new Uint8Array(await file.arrayBuffer());
    const probe = await pdfjs.getDocument({ data }).promise;
    const total = probe.numPages;
    await probe.destroy();
    const pages = await renderPdfFile(file);
    return {
      pages,
      truncatedFromPages: total > MAX_PDF_PAGES ? total : null,
    };
  }

  const isPng = header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isWebp =
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50;

  if (!isPng && !isJpeg && !isWebp) {
    throw new Error('UNSUPPORTED_FILE_TYPE');
  }

  const pages = await renderImageFile(file);
  return { pages, truncatedFromPages: null };
}

export function revokePreparedPages(pages: readonly PreparedPage[]): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  for (const p of pages) {
    if (p.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(p.previewUrl);
    }
  }
}
