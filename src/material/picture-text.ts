import { createHash, randomUUID } from "node:crypto";

import type { ScannedPageReader } from "../files/selected-document.js";
import { materialOcrFailureText } from "./material-error-text.js";
import { MAX_OCR_INPUT_BYTES } from "./material-ocr-contract.js";
import type { MaterialOcrResult, MaterialOcrWorkerPort } from "./material-ocr-service.js";
import type { MaterialMediaKind } from "./material-types.js";

/** As long as one page may take. */
const PICTURE_TIME_MS = 120_000;
/** The worker takes no document that needs longer. */
const DOCUMENT_TIME_MS = 595_000;

/** Recognizes the text of a picture or a scan put into the chat. Neither the file nor the text is stored. */
export class PictureTextReader implements ScannedPageReader {
  public constructor(private readonly worker: Pick<MaterialOcrWorkerPort, "process">) {}

  public async read(picture: unknown): Promise<string> {
    const mediaKind = picture instanceof Uint8Array ? pictureKind(picture) : undefined;
    if (picture instanceof Uint8Array && picture.byteLength > MAX_OCR_INPUT_BYTES) {
      throw new Error("图片超过 20 MB，请缩小或截取需要的部分");
    }
    if (!(picture instanceof Uint8Array) || !mediaKind) {
      throw new Error("对话只能识别 PNG 和 JPG 图片，请截图后粘贴，或另存为 PNG 再添加");
    }
    const { text } = await this.#recognize(picture, mediaKind, PICTURE_TIME_MS);
    if (!text.trim()) throw new Error("图片里没有识别出文字，请换一张更清楚的截图");
    return text.trim();
  }

  public async readPages(pdf: Uint8Array, pages: readonly number[]): Promise<string[]> {
    const time = Math.min(DOCUMENT_TIME_MS, PICTURE_TIME_MS * pages.length);
    const { pageTexts, text } = await this.#recognize(pdf, "scanned_pdf", time, [...pages]);
    return pageTexts ?? (pages.length === 1 ? [text] : []);
  }

  #recognize(file: Uint8Array, mediaKind: MaterialMediaKind, time: number, pages?: number[]): Promise<MaterialOcrResult> {
    const jobId = `picture-${randomUUID()}`;
    return this.worker.process({
      jobId, materialId: jobId, mediaKind, ...(pages ? { pages } : {}),
      contentHash: createHash("sha256").update(file).digest("hex"), contentVersion: 1, generation: 1,
      bytes: Uint8Array.from(file), deadlineAt: new Date(Date.now() + time).toISOString(),
    }).catch((error: unknown) => { throw new Error(materialOcrFailureText(error)); });
  }
}

function pictureKind(bytes: Uint8Array): "png" | "jpeg" | undefined {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  return bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpeg" : undefined;
}
