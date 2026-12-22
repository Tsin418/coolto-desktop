import { lstat, readFile } from "node:fs/promises";
import { basename } from "node:path";

import { MAX_OCR_INPUT_BYTES } from "../../../material/material-ocr-contract.js";
import type { ChosenPicture } from "../../shared/types/conversations.js";

/** The picture the user just picked in the file dialog; nothing for any other kind of file. */
export async function chosenPicture(path: string): Promise<ChosenPicture | undefined> {
  const type = /\.png$/iu.test(path) ? "image/png" : /\.jpe?g$/iu.test(path) ? "image/jpeg" : undefined;
  if (!type) return undefined;
  const file = await lstat(path);
  if (!file.isFile()) throw new Error("为了保护本地文件边界，不能选择符号链接或已失效的附件");
  if (file.size > MAX_OCR_INPUT_BYTES) throw new Error("图片超过 20 MB，请缩小或截取需要的部分");
  return { picture: Uint8Array.from(await readFile(path)), filename: basename(path), type };
}
