import { setImmediate } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

/** Recognized as they are up to here. */
const MAX_PIXELS = 25_000_000;
/** An A4 page photographed at 350 dpi: more pixels only take longer. */
const REDUCED_PIXELS = 12_000_000;
/** The 108 megapixels of a phone camera. The worker then needs 1 GB for a moment, all it may use. */
const MAX_DECODED_PIXELS = 110_000_000;

/** The picture itself, or a smaller copy when recognizing it at full size would need too much memory. */
export async function readablePicture(picture: Buffer, nodeRequire: NodeJS.Require): Promise<Buffer> {
  const pixels = pixelsFromHeader(picture);
  if (pixels <= MAX_PIXELS) return picture;
  if (pixels > MAX_DECODED_PIXELS) throw new Error("图片像素太多，请缩小或截取需要的部分");
  const reduced = await reducedPicture(picture, nodeRequire);
  // Until this turn has ended, the finished call still holds the decoded picture.
  await setImmediate();
  collectGarbage();
  return reduced;
}

async function reducedPicture(picture: Buffer, nodeRequire: NodeJS.Require): Promise<Buffer> {
  const { createCanvas, loadImage } = nodeRequire("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
  const image = await loadImage(picture);
  const scale = Math.sqrt(REDUCED_PIXELS / (image.width * image.height));
  const canvas = createCanvas(Math.floor(image.width * scale), Math.floor(image.height * scale));
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toBuffer("image/png");
}

/** The decoded picture would otherwise stay in memory next to the language data. */
function collectGarbage(): void {
  try {
    setFlagsFromString("--expose-gc");
    (runInNewContext("gc") as () => void)();
  } catch { /* Then the memory limit of the worker decides. */ }
}

function pixelsFromHeader(bytes: Buffer): number {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
    return bytes.readUInt32BE(16) * bytes.readUInt32BE(20);
  }
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) return jpegPixelsFromHeader(bytes);
  throw new Error("OCR 图片尺寸无法安全解析");
}

function jpegPixelsFromHeader(bytes: Buffer): number {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xFF) { offset += 1; continue; }
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xC0 && marker <= 0xC3) return bytes.readUInt16BE(offset + 5) * bytes.readUInt16BE(offset + 7);
    if (length < 2) break;
    offset += 2 + length;
  }
  throw new Error("OCR JPEG 尺寸无法安全解析");
}
