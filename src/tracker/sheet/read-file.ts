/** A file the user chose, as rows of cells. */
import { decodeSheetText } from "./decode.js";
import { parseDelimited } from "./delimited.js";
import { readXlsx } from "./xlsx.js";

export const MAX_SHEET_FILE_BYTES = 5 * 1024 * 1024;
/** Said when a file cannot be read; copying the cells always works. */
export const PASTE_INSTEAD = "这个文件读不了。在表格里全选复制，粘贴到这里。";
export const FILE_TOO_LARGE = "文件超过 5 MB。在表格里选中要导入的部分，复制后粘贴到这里。";

export async function readSheetFile(name: string, bytes: Uint8Array): Promise<string[][]> {
  if (bytes.length > MAX_SHEET_FILE_BYTES) throw new Error(FILE_TOO_LARGE);
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (/\.(xls|et|numbers)$/iu.test(name)) throw new Error(PASTE_INSTEAD);
  if (zipped || /\.xlsx$/iu.test(name)) {
    return readXlsx(bytes).catch((cause: unknown) => { throw new Error(PASTE_INSTEAD, { cause }); });
  }
  const text = decodeSheetText(bytes);
  if (text.includes("\u0000")) throw new Error(PASTE_INSTEAD);
  return parseDelimited(text);
}
