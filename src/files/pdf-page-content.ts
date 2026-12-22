import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

/** pdf.js operator codes, passed in because the module can only be loaded with `require`. */
export type PdfOperatorCodes = typeof import("pdfjs-dist/legacy/build/pdf.mjs")["OPS"];

/**
 * Path data drawn by a page background, a frame and a few header or footer rules. Text turned
 * into outlines goes past this within a word.
 */
const MAX_DECORATION_PATH_VALUES = 120;

/**
 * Whether a page without extractable text still shows something a reader would miss: a scanned
 * image, outlined text, or glyphs with no Unicode mapping. A blank page has nothing to OCR.
 */
export async function pageHasUnreadableContent(
  page: PDFPageProxy,
  ops: PdfOperatorCodes,
): Promise<boolean> {
  let list: Awaited<ReturnType<PDFPageProxy["getOperatorList"]>>;
  try {
    list = await page.getOperatorList();
  } catch {
    return true;
  }
  const images = new Set<number>([
    ops.paintImageXObject, ops.paintImageXObjectRepeat, ops.paintInlineImageXObject,
    ops.paintInlineImageXObjectGroup, ops.paintImageMaskXObject,
    ops.paintImageMaskXObjectGroup, ops.paintImageMaskXObjectRepeat,
  ]);
  let pathValues = 0;
  for (const [index, code] of list.fnArray.entries()) {
    const args = list.argsArray[index] as unknown[] | null;
    if (images.has(code)) return true;
    if (code === ops.showText && hasVisibleGlyph(args?.[0])) return true;
    if (code === ops.constructPath && args?.[0] !== ops.endPath) {
      pathValues += pathLength(args?.[1]);
      if (pathValues > MAX_DECORATION_PATH_VALUES) return true;
    }
  }
  return false;
}

function hasVisibleGlyph(glyphs: unknown): boolean {
  return Array.isArray(glyphs) && glyphs.some((glyph: unknown) => {
    if (!glyph || typeof glyph !== "object") return false;
    const { unicode, isSpace } = glyph as { unicode?: unknown; isSpace?: unknown };
    return isSpace !== true && !(typeof unicode === "string" && /^\s+$/u.test(unicode));
  });
}

function pathLength(paths: unknown): number {
  if (!Array.isArray(paths)) return 0;
  return paths.reduce((sum: number, path: unknown) =>
    sum + (ArrayBuffer.isView(path) ? (path as Float32Array).length
      : Array.isArray(path) ? path.length : 0), 0);
}
