import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { setImmediate } from "node:timers/promises";

import { createCanvas, loadImage } from "@napi-rs/canvas";

import { readablePicture } from "../src/desktop/main/material/material-ocr-picture.js";

const nodeRequire = createRequire(import.meta.url);

/** Left half red, right half blue, so a wrong size or a cut-off picture shows. */
function picture(width: number, height: number, type: "image/png" | "image/jpeg"): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ff0000"; context.fillRect(0, 0, width / 2, height);
  context.fillStyle = "#0000ff"; context.fillRect(width / 2, 0, width / 2, height);
  return type === "image/png" ? canvas.toBuffer("image/png") : canvas.toBuffer("image/jpeg", 80);
}

/** A PNG that only says how large it is. */
function pngHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
}

test("a picture of an ordinary size is recognized as it is", async () => {
  const png = picture(400, 300, "image/png");
  assert.equal(await readablePicture(png, nodeRequire), png);
});

// A 48-megapixel phone photo was refused, although it is only read better than others.
for (const type of ["image/png", "image/jpeg"] as const) {
  test(`a photo over 25 megapixels is made smaller instead of refused (${type})`, async () => {
    const small = await readablePicture(picture(8_000, 6_000, type), nodeRequire);
    const image = await loadImage(small);
    const pixels = image.width * image.height;
    assert.ok(pixels > 10_000_000 && pixels <= 12_000_000, `${image.width}x${image.height}`);
    assert.ok(Math.abs(image.width / image.height - 4 / 3) < 0.01);
    const context = createCanvas(image.width, image.height).getContext("2d");
    context.drawImage(image, 0, 0);
    const [red, , blueOfLeft] = context.getImageData(100, image.height - 100, 1, 1).data;
    const [redOfRight, , blue] = context.getImageData(image.width - 100, 100, 1, 1).data;
    assert.ok(red! > 200 && blueOfLeft! < 60 && blue! > 200 && redOfRight! < 60);
  });
}

test("the memory of the full-size picture is given back before the text is recognized", async () => {
  const large = picture(10_000, 8_000, "image/jpeg");
  await readablePicture(large, nodeRequire);
  const before = process.memoryUsage().rss;
  for (let round = 0; round < 3; round += 1) await readablePicture(large, nodeRequire);
  const kept = (process.memoryUsage().rss - before) / 1024 / 1024;
  // Decoded it takes 305 MB each time.
  assert.ok(kept < 150, `kept ${Math.round(kept)} MB`);
});

// The test above starts with one picture already read, so it cannot see a single one that stays.
test("no decoded full-size picture is left when the smaller one is returned", async () => {
  let collected = 0;
  const registry = new FinalizationRegistry(() => { collected += 1; });
  const canvas = nodeRequire("@napi-rs/canvas") as { loadImage(source: Buffer): Promise<object> };
  const watched = ((name: string) => name !== "@napi-rs/canvas" ? nodeRequire(name) : {
    ...canvas,
    loadImage: async (source: Buffer) => {
      const image = await canvas.loadImage(source);
      registry.register(image, undefined);
      return image;
    },
  }) as NodeJS.Require;
  const large = picture(10_000, 8_000, "image/jpeg");
  for (let round = 1; round <= 3; round += 1) {
    await readablePicture(large, watched);
    for (let turn = 0; turn < 10; turn += 1) await setImmediate();
    assert.equal(collected, round);
  }
});

test("a picture that would not fit in memory is refused by its header", async () => {
  await assert.rejects(readablePicture(pngHeader(40_000, 40_000), nodeRequire), /像素太多/u);
  await assert.rejects(readablePicture(Buffer.from("GIF89a"), nodeRequire), /无法安全解析/u);
});
