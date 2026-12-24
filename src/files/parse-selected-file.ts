import { docxUnpacksTooLarge } from "./docx-size-limit.js";
import { docxText } from "./docx-text.js";
import { readableParseError } from "./file-parse-errors.js";
import { decodeTextBytes } from "./legacy-text-decoding.js";
import { splitPart, type ParsedMaterialChunk } from "./material-chunks.js";
import { MAX_MATERIAL_CHARS, tooMuchText, unpacksTooLarge } from "./material-limits.js";
import { parsePdfPages } from "./pdf-pages.js";
import type {
  MaterialSelectedFileContent,
  SelectedFileContent,
} from "./types.js";

export { chunkMaterialText, type ParsedMaterialChunk } from "./material-chunks.js";
export { MAX_MATERIAL_CHARS } from "./material-limits.js";

export interface ParsedSelectedFile {
  fileId: string;
  filename: string;
  text: string;
  charCount: number;
  truncated: boolean;
}

export interface ParsedMaterialDocument extends ParsedSelectedFile {
  chunks: ParsedMaterialChunk[];
  requiresOcr: boolean;
  ocrPages: number[];
}

export interface ParseSelectedMaterialOptions {
  allowOcr?: boolean;
}

/** One part per page of a PDF, one for any other file; `ocrPages` hold something, but no text. */
export interface SelectedFileParts {
  parts: Array<{ label: string; text: string }>;
  ocrPages: number[];
}

export async function parseSelectedFile(
  selectedFile: SelectedFileContent,
): Promise<ParsedSelectedFile> {
  const { fileId, filename, text, charCount, truncated } = await parseSelectedMaterialDocument(selectedFile);
  return { fileId, filename, text, charCount, truncated };
}

export async function parseSelectedMaterialDocument(
  selectedFile: SelectedFileContent | MaterialSelectedFileContent,
  options: ParseSelectedMaterialOptions = {},
): Promise<ParsedMaterialDocument> {
  const read = await readFileParts(selectedFile);
  const document = documentFromParts(selectedFile, read);
  if (document.requiresOcr && !options.allowOcr) {
    throw notReadable(document.filename, read.ocrPages, document.text);
  }
  return document;
}

export async function readFileParts(
  { metadata, content }: SelectedFileContent | MaterialSelectedFileContent,
): Promise<SelectedFileParts> {
  switch (metadata.type) {
    case "png": case "jpg": case "jpeg":
      return { parts: [], ocrPages: [1] };
    case "pdf": {
      const pages = await parsePdfPages(metadata.filename, content);
      // 整份都没有文本时仍按扫描件处理；否则只有真正有内容却读不出文本的页才需要 OCR。
      const hasText = pages.some((page) => page.text.trim());
      return {
        parts: pages.map(({ text }, index) => ({ label: `第 ${index + 1} 页`, text })),
        ocrPages: pages.flatMap((page, index) => (hasText ? page.unreadable : true) ? [index + 1] : []),
      };
    }
    case "docx":
      return { parts: [{ label: "文档正文", text: await parseDocx(metadata.filename, content) }], ocrPages: [] };
    case "text": case "markdown":
      return { parts: [{ label: "文档正文", text: decodeText(content) }], ocrPages: [] };
    default:
      return { parts: [], ocrPages: [] };
  }
}

export function documentFromParts(
  { metadata }: SelectedFileContent | MaterialSelectedFileContent,
  { parts, ocrPages }: SelectedFileParts,
): ParsedMaterialDocument {
  const filled = parts
    .map((part) => ({ ...part, text: part.text.trim() }))
    .filter((part) => part.text);
  const text = filled.map((part) => part.text).join("\n\n");
  if (!text && !ocrPages.length) throw new Error(`未能从 ${metadata.filename} 提取文本`);
  if (text.length > MAX_MATERIAL_CHARS) throw tooMuchText();
  return {
    fileId: metadata.id,
    filename: metadata.filename,
    text,
    charCount: text.length,
    truncated: false,
    chunks: filled.flatMap((part) => splitPart(part.label, part.text))
      .map((chunk, index) => ({ id: `chunk-${index + 1}`, index, ...chunk })),
    requiresOcr: ocrPages.length > 0,
    ocrPages,
  };
}

/** A photo, a screenshot, a scan or a PDF made of them: the user knows which, the host does not. */
export function notReadable(filename: string, pages: readonly number[], text: string): Error {
  const numbers = pages.join("、");
  return text
    ? new Error(`“${filename}”第 ${numbers} 页没有可读取的文字，可能是照片或扫描件。请换一份能选中文字的文件，或把文字直接粘贴到对话`)
    : new Error(`“${filename}”里没有可读取的文字，可能是照片或扫描件。请换一份能选中文字的文件，或把文字直接粘贴到对话`);
}

async function parseDocx(filename: string, content: Buffer): Promise<string> {
  try {
    if (!docxUnpacksTooLarge(content)) return await docxText(content);
  } catch (error: unknown) {
    throw readableParseError("docx", filename, content, error);
  }
  throw unpacksTooLarge(filename);
}

// Windows 记事本 / Git autocrlf 产出 CRLF，统一成 LF 才能按段落分块、匹配多段选区；
// 无 BOM 的 UTF-16 或二进制内容会带 NUL，直接拒绝，避免污染材料与导出包。
// 无 BOM 的旧编码按系统区域选择顺序（见 legacy-text-decoding.ts）。
function decodeText(content: Buffer): string {
  const text = decodeTextBytes(content).replace(/\r\n?/gu, "\n");
  if (text.includes("\u0000")) throw new Error("无法识别文本文件编码");
  return text;
}
