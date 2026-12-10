import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { inflateSync } from "node:zlib";

import {
  TRAY_ICON_PNG_1X,
  TRAY_ICON_PNG_2X,
} from "../src/desktop/main/tray-icon-data.js";

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** Decodes the PNG far enough to prove every pixel row is present. */
function decodePng(base64: string) {
  const png = Buffer.from(base64, "base64");
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "PNG signature");
  let offset = 8;
  let header: { width: number; height: number; depth: number; type: number } | undefined;
  const idat: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("latin1");
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      header = {
        width: data.readUInt32BE(0), height: data.readUInt32BE(4),
        depth: data[8]!, type: data[9]!,
      };
    }
    if (type === "IDAT") idat.push(data);
    offset += 12 + length;
  }
  assert.ok(header, "IHDR chunk");
  const pixels = inflateSync(Buffer.concat(idat));
  const channels = CHANNELS[header.type];
  assert.ok(channels, `supported colour type ${header.type}`);
  assert.equal(header.depth, 8);
  // One filter byte per row plus width * channels bytes of samples.
  assert.equal(pixels.length, header.height * (1 + header.width * channels));
  return { ...header, pixels, channels };
}

/** Reverses PNG row filters (spec section 9) and counts non-transparent pixels. */
function opaquePixelCount(image: ReturnType<typeof decodePng>): number {
  const bpp = image.channels;
  const rowBytes = image.width * bpp;
  let previous = Buffer.alloc(rowBytes);
  let count = 0;
  for (let row = 0; row < image.height; row += 1) {
    const start = row * (rowBytes + 1);
    const filter = image.pixels[start]!;
    const line = Buffer.from(image.pixels.subarray(start + 1, start + 1 + rowBytes));
    for (let i = 0; i < rowBytes; i += 1) {
      const left = i >= bpp ? line[i - bpp]! : 0;
      const up = previous[i]!;
      const upLeft = i >= bpp ? previous[i - bpp]! : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter];
      assert.notEqual(predictor, undefined, `valid filter ${filter}`);
      line[i] = (line[i]! + predictor!) & 0xff;
    }
    for (let column = 0; column < image.width; column += 1) {
      if (bpp !== 4 || line[column * 4 + 3]! > 0) count += 1;
    }
    previous = line;
  }
  return count;
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

test("tray icon embeds complete 16px and 32px PNGs", () => {
  const small = decodePng(TRAY_ICON_PNG_1X);
  const large = decodePng(TRAY_ICON_PNG_2X);
  assert.deepEqual([small.width, small.height], [16, 16]);
  assert.deepEqual([large.width, large.height], [32, 32]);
  // An empty/transparent image would leave Windows users no way back to a
  // window that was closed to the tray.
  assert.ok(opaquePixelCount(small) > 16 * 16 / 2);
  assert.ok(opaquePixelCount(large) > 32 * 32 / 2);
});

test("desktop shell builds the tray from the embedded icon data", async () => {
  const source = await readFile(
    new URL("../src/desktop/main/desktop-window-shell.ts", import.meta.url), "utf8",
  );
  assert.match(source, /new Tray\(createTrayIcon\(\)\)/u);
  assert.match(source, /scaleFactor: 2, buffer: Buffer\.from\(TRAY_ICON_PNG_2X/u);
});
