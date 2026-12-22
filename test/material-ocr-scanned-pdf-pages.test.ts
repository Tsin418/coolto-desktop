import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { createCanvas, loadImage } from "@napi-rs/canvas";

import { scannedPdfPages } from "../src/desktop/main/material/material-ocr-pdf-pages.js";

const nodeRequire = createRequire(import.meta.url);
const RED_BLUE_PIXELS = "ff0000" + "0000ff";

/** Each page draws a two-pixel image (red, blue) over its left half, the way a scan fills a page. */
function scannedPdf(pageCount: number, size = 200): Uint8Array {
  const content = `q ${size / 2} 0 0 ${size} 0 0 cm /Scan Do Q`;
  const pageIds = Array.from({ length: pageCount }, (_value, index) => 5 + index);
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(" ")}]/Count ${pageCount}>>`,
    `<</Length ${content.length}>>stream\n${content}\nendstream`,
    `<</Type/XObject/Subtype/Image/Width 2/Height 1/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/ASCIIHexDecode/Length ${RED_BLUE_PIXELS.length + 1}>>stream\n${RED_BLUE_PIXELS}>\nendstream`,
    ...pageIds.map(() => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${size} ${size}]/Contents 3 0 R/Resources<</XObject<</Scan 4 0 R>>>>>>`),
  ];
  let body = "%PDF-1.7\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj${object}endobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

async function pixelsOf(png: Buffer) {
  const image = await loadImage(png);
  const context = createCanvas(image.width, image.height).getContext("2d");
  context.drawImage(image, 0, 0);
  return {
    size: [image.width, image.height],
    at: (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data],
  };
}

async function drawn(pdf: Uint8Array): Promise<Buffer[]> {
  const pages: Buffer[] = [];
  for await (const page of scannedPdfPages(pdf, nodeRequire)) pages.push(page);
  return pages;
}

test("every page of a scanned PDF is drawn for recognition on a white page", async () => {
  const pages = await drawn(scannedPdf(2));
  assert.equal(pages.length, 2);
  for (const page of pages) {
    const { size, at } = await pixelsOf(page);
    assert.deepEqual(size, [400, 400]);
    assert.deepEqual(at(20, 200), [255, 0, 0, 255]);
    assert.deepEqual(at(180, 200), [0, 0, 255, 255]);
    assert.deepEqual(at(300, 200), [255, 255, 255, 255]);
  }
});

test("a scan over the page or pixel limit is refused before it is drawn", async () => {
  await assert.rejects(drawn(scannedPdf(51)), /50 页上限/u);
  await assert.rejects(drawn(scannedPdf(1, 5_100)), /像素超过上限/u);
});

// A photo saved as a PDF has one point for each pixel. Drawn at twice that, one page was over the
// limit and eight pages took more than a gigabyte.
test("a page that is already large is drawn no larger than it needs to be read", async () => {
  const [page] = await drawn(scannedPdf(1, 3_500));
  const { size, at } = await pixelsOf(page!);
  assert.ok(size[0]! >= 1_900 && size[0]! * size[1]! <= 4_000_000, `drawn at ${size.join("x")}`);
  assert.deepEqual(at(100, 100), [255, 0, 0, 255]);
});

test("pages are drawn one at a time, and share the limit of the document", async () => {
  const pages = scannedPdfPages(scannedPdf(50, 3_500), nodeRequire);
  const { value } = await pages.next();
  const { size } = await pixelsOf(value as Buffer);
  assert.ok(size[0]! * size[1]! * 50 <= 250_000_000, `drawn at ${size.join("x")}`);
  await pages.return(undefined);
});
