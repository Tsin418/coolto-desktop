import { pdfjsDataOptions } from "../../../files/pdfjs-data-paths.js";
import { loadPdfjs } from "../../../files/pdfjs-environment.js";

export const MAX_OCR_PAGES = 50;
export const MAX_OCR_PAGE_PIXELS = 25_000_000;
export const MAX_OCR_DOCUMENT_PIXELS = 250_000_000;
const RENDER_SCALE = 2;
/** An A4 page at 200 dpi. Larger pages take more memory and are not read any better. */
const MAX_DRAWN_PIXELS = 4_000_000;

/**
 * Draws the pages of a scanned PDF to PNG, each when it is asked for: a whole scan at once would
 * need more memory than recognizing it. Every page fits its share of the document's pixel limit.
 */
export async function* scannedPdfPages(
  bytes: Uint8Array, nodeRequire: NodeJS.Require, only?: readonly number[],
): AsyncGenerator<Buffer, void> {
  const canvasModule = nodeRequire("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
  const globals = globalThis as Record<string, unknown>;
  if (typeof globals.DOMMatrix !== "function") globals.DOMMatrix = canvasModule.DOMMatrix;
  if (typeof globals.DOMPoint !== "function") globals.DOMPoint = canvasModule.DOMPoint;
  const { getDocument } = loadPdfjs(nodeRequire);
  const loadingTask = getDocument({ data: bytes, ...pdfjsDataOptions((id) => nodeRequire.resolve(id)) });
  try {
    const document = await loadingTask.promise;
    if (document.numPages > MAX_OCR_PAGES) throw new Error("OCR 页数超过 50 页上限");
    const numbers = only ?? Array.from({ length: document.numPages }, (_, index) => index + 1);
    const budget = Math.min(MAX_DRAWN_PIXELS, MAX_OCR_DOCUMENT_PIXELS / Math.max(1, numbers.length));
    // pdf.js 6 opens the 2D context itself; in Node its own factory uses this canvas class too.
    const canvas = canvasModule.createCanvas(1, 1);
    for (const number of numbers) {
      const page = await document.getPage(number);
      const nominal = page.getViewport({ scale: 1 });
      const area = nominal.width * nominal.height;
      if (!(area > 0 && area <= MAX_OCR_PAGE_PIXELS)) throw new Error("OCR 像素超过上限");
      const viewport = page.getViewport({ scale: Math.min(RENDER_SCALE, Math.sqrt(budget / area)) });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({ canvas, viewport }).promise;
      const image = canvas.toBuffer("image/png");
      page.cleanup();
      yield image;
    }
  } finally { await loadingTask.destroy(); }
}
