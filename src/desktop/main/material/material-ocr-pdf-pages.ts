import { pdfjsDataOptions } from "../../../files/pdfjs-data-paths.js";

export const MAX_OCR_PAGES = 50;
export const MAX_OCR_PAGE_PIXELS = 25_000_000;
export const MAX_OCR_DOCUMENT_PIXELS = 250_000_000;
const RENDER_SCALE = 2;

/** Draws every page of a scanned PDF to a PNG for recognition, within the page and pixel limits. */
export async function renderScannedPdfPages(bytes: Uint8Array, nodeRequire: NodeJS.Require): Promise<Buffer[]> {
  const canvasModule = nodeRequire("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
  const globals = globalThis as Record<string, unknown>;
  if (typeof globals.DOMMatrix !== "function") globals.DOMMatrix = canvasModule.DOMMatrix;
  if (typeof globals.DOMPoint !== "function") globals.DOMPoint = canvasModule.DOMPoint;
  const { getDocument } = nodeRequire("pdfjs-dist/legacy/build/pdf.mjs") as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({ data: bytes, ...pdfjsDataOptions((id) => nodeRequire.resolve(id)) });
  const pages: Buffer[] = [];
  let totalPixels = 0;
  try {
    const document = await loadingTask.promise;
    if (document.numPages > MAX_OCR_PAGES) throw new Error("OCR 页数超过 50 页上限");
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const viewport = page.getViewport({ scale: RENDER_SCALE });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      const pixels = width * height;
      if (pixels > MAX_OCR_PAGE_PIXELS || (totalPixels += pixels) > MAX_OCR_DOCUMENT_PIXELS) throw new Error("OCR 像素超过上限");
      const canvas = canvasModule.createCanvas(width, height);
      // pdf.js 6 opens the 2D context itself; in Node its own factory uses this canvas class too.
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas.toBuffer("image/png"));
    }
  } finally { await loadingTask.destroy(); }
  return pages;
}
