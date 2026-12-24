import { createRequire } from "node:module";

import { readableParseError } from "./file-parse-errors.js";
import { unpacksTooLarge } from "./material-limits.js";
import { pdfUnpacksTooLarge } from "./pdf-size-limit.js";
import { pdfjsDataOptions } from "./pdfjs-data-paths.js";
import { ensurePdfEnvironment, loadPdfjs } from "./pdfjs-environment.js";

const nodeRequire = createRequire(import.meta.url);
/** Sharp enough for the width the detail page gives it, at 200% too. */
const PREVIEW_WIDTH = 1_100;
/** A page can be a very long strip. */
const MAX_PREVIEW_HEIGHT = 2_200;

/** The first page as a picture, drawn on this computer. */
export async function pdfFirstPage(filename: string, content: Uint8Array): Promise<{ png: Uint8Array; pageCount: number }> {
  if (pdfUnpacksTooLarge(Buffer.from(content))) throw unpacksTooLarge(filename);
  await ensurePdfEnvironment();
  const { createCanvas } = nodeRequire("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
  const { getDocument } = loadPdfjs(nodeRequire);
  const loadingTask = getDocument({
    data: Uint8Array.from(content), ...pdfjsDataOptions((id) => nodeRequire.resolve(id)),
  });
  try {
    const document = await loadingTask.promise;
    const page = await document.getPage(1);
    const nominal = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(PREVIEW_WIDTH / nominal.width, MAX_PREVIEW_HEIGHT / nominal.height),
    });
    const canvas = createCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)));
    await page.render({ canvas, viewport }).promise;
    return { png: new Uint8Array(canvas.toBuffer("image/png")), pageCount: document.numPages };
  } catch (error: unknown) {
    throw readableParseError("pdf", filename, Buffer.from(content), error);
  } finally {
    await loadingTask.destroy();
  }
}
