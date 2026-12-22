import { createHash, randomUUID } from "node:crypto";

import { materialOcrFailureText } from "./material-error-text.js";
import { MAX_OCR_INPUT_BYTES } from "./material-ocr-contract.js";
import type { MaterialOcrWorkerPort } from "./material-ocr-service.js";

/** As long as one page may take. */
const PICTURE_TIME_MS = 120_000;

/** Recognizes the text of a picture put into the chat. Neither the picture nor the text is stored. */
export class PictureTextReader {
  public constructor(private readonly worker: Pick<MaterialOcrWorkerPort, "process">) {}

  public async read(picture: unknown): Promise<string> {
    const mediaKind = picture instanceof Uint8Array ? pictureKind(picture) : undefined;
    if (picture instanceof Uint8Array && picture.byteLength > MAX_OCR_INPUT_BYTES) {
      throw new Error("图片超过 20 MB，请缩小或截取需要的部分");
    }
    if (!(picture instanceof Uint8Array) || !mediaKind) {
      throw new Error("对话只能识别 PNG 和 JPG 图片，请截图后粘贴，或另存为 PNG 再添加");
    }
    const jobId = `picture-${randomUUID()}`;
    const { text } = await this.worker.process({
      jobId, materialId: jobId, mediaKind,
      contentHash: createHash("sha256").update(picture).digest("hex"), contentVersion: 1, generation: 1,
      bytes: Uint8Array.from(picture), deadlineAt: new Date(Date.now() + PICTURE_TIME_MS).toISOString(),
    }).catch((error: unknown) => { throw new Error(materialOcrFailureText(error)); });
    if (!text.trim()) throw new Error("图片里没有识别出文字，请换一张更清楚的截图");
    return text.trim();
  }
}

function pictureKind(bytes: Uint8Array): "png" | "jpeg" | undefined {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  return bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpeg" : undefined;
}
