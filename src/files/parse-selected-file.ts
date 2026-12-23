import { createRequire } from "node:module";

import { docxUnpacksTooLarge } from "./docx-size-limit.js";
import { docxText } from "./docx-text.js";
import { readableParseError } from "./file-parse-errors.js";
import { decodeTextBytes } from "./legacy-text-decoding.js";
import { splitLongParagraph } from "./material-chunk-cut.js";
import { extractLayoutText } from "./pdf-layout.js";
import { pageHasUnreadableContent } from "./pdf-page-content.js";
import { lowestText, withoutRunningEdges } from "./pdf-page-edges.js";
import { pdfUnpacksTooLarge } from "./pdf-size-limit.js";
import { pdfjsDataOptions } from "./pdfjs-data-paths.js";
import { ensurePdfEnvironment, loadPdfjs } from "./pdfjs-environment.js";
import type {
  MaterialSelectedFileContent,
  SelectedFileContent,
} from "./types.js";

// 主进程代码在发布构建里由原生保护模块经 vm 执行（protect-main-bundle），
// vm 上下文不支持 dynamic import()（报 "A dynamic import callback was not
// specified"）；require 由加载器真实传入，因此按需加载必须走 createRequire。
const nodeRequire = createRequire(import.meta.url);

export const MAX_MATERIAL_CHARS = 180_000;
const MAX_CHUNK_CHARS = 6_000;

export interface ParsedSelectedFile {
  fileId: string;
  filename: string;
  text: string;
  charCount: number;
  truncated: boolean;
}

export interface ParsedMaterialChunk {
  id: string;
  index: number;
  label: string;
  text: string;
}

export interface ParsedMaterialDocument extends ParsedSelectedFile {
  chunks: ParsedMaterialChunk[];
  requiresOcr: boolean;
  ocrPages: number[];
}

export interface ParseSelectedMaterialOptions {
  allowOcr?: boolean;
}

export async function parseSelectedFile(
  selectedFile: SelectedFileContent,
): Promise<ParsedSelectedFile> {
  const document = await parseSelectedMaterialDocument(selectedFile);
  if (document.requiresOcr) throw picturesOnly(selectedFile.metadata.filename, document.ocrPages, document.text);
  const { chunks: _chunks, requiresOcr: _requiresOcr, ocrPages: _ocrPages, ...parsed } = document;
  return parsed;
}

export async function parseSelectedMaterialDocument(
  selectedFile: SelectedFileContent | MaterialSelectedFileContent,
  options: ParseSelectedMaterialOptions = {},
): Promise<ParsedMaterialDocument> {
  let parts: Array<{ label: string; text: string }>;
  let ocrPages: number[] = [];
  const imageInput = selectedFile.metadata.type === "png"
    || selectedFile.metadata.type === "jpg"
    || selectedFile.metadata.type === "jpeg";
  if (imageInput) {
    parts = [];
    ocrPages = [1];
  } else {
    switch (selectedFile.metadata.type) {
      case "pdf": {
        const pages = await parsePdfPages(selectedFile.metadata.filename, selectedFile.content);
        parts = pages.map(({ text }, index) => ({ label: `第 ${index + 1} 页`, text }));
        // 整份都没有文本时仍按扫描件处理；否则只有真正有内容却读不出文本的页才需要 OCR。
        const hasText = pages.some((page) => page.text.trim());
        ocrPages = pages.flatMap((page, index) =>
          (hasText ? page.unreadable : true) ? [index + 1] : []);
        break;
      }
      case "docx":
        parts = [{ label: "文档正文", text: await parseDocx(selectedFile.metadata.filename, selectedFile.content) }];
        break;
      case "text":
      case "markdown":
        parts = [{ label: "文档正文", text: decodeText(selectedFile.content) }];
        break;
      default:
        parts = [];
    }
  }
  const normalizedParts = parts
    .map((part) => ({ ...part, text: part.text.trim() }))
    .filter((part) => part.text);
  const normalized = normalizedParts.map((part) => part.text).join("\n\n");
  const requiresOcr = imageInput || ocrPages.length > 0;
  if (!normalized && !requiresOcr) {
    throw new Error(`未能从 ${selectedFile.metadata.filename} 提取文本`);
  }
  if (requiresOcr && !options.allowOcr) throw picturesOnly(selectedFile.metadata.filename, ocrPages, normalized);
  if (normalized.length > MAX_MATERIAL_CHARS) throw tooMuchText();
  const chunks = normalizedParts.flatMap((part) => splitPart(part.label, part.text));
  return {
    fileId: selectedFile.metadata.id,
    filename: selectedFile.metadata.filename,
    text: normalized,
    charCount: normalized.length,
    truncated: false,
    chunks: chunks.map((chunk, index) => ({
      id: `chunk-${index + 1}`,
      index,
      ...chunk,
    })),
    requiresOcr,
    ocrPages,
  };
}

/** A photo, a screenshot, a scan or a PDF made of them: the user knows which, the host does not. */
function picturesOnly(filename: string, pages: readonly number[], text: string): Error {
  const numbers = pages.join("、");
  return text
    ? new Error(`“${filename}”第 ${numbers} 页没有可读取的文字，可能是照片或扫描件。请把它导入“材料库”识别文字，再粘贴到对话`)
    : new Error(`“${filename}”里没有可读取的文字，可能是照片或扫描件。请把它导入“材料库”识别文字，再粘贴到对话`);
}

export function chunkMaterialText(label: string, text: string): ParsedMaterialChunk[] {
  const normalized = text.trim();
  if (!normalized) return [];
  return splitPart(label, normalized).map((chunk, index) => ({
    id: `chunk-${index + 1}`, index, ...chunk,
  }));
}

async function parsePdfPages(
  filename: string,
  content: Buffer,
): Promise<Array<{ text: string; unreadable: boolean }>> {
  if (pdfUnpacksTooLarge(content)) throw unpacksTooLarge(filename);
  await ensurePdfEnvironment();
  const { getDocument, OPS } = loadPdfjs(nodeRequire);
  const loadingTask = getDocument({
    data: new Uint8Array(content),
    ...pdfjsDataOptions((id) => nodeRequire.resolve(id)),
  });
  const document = await loadingTask.promise.catch((error: unknown) => {
    throw readableParseError("pdf", filename, content, error);
  });
  const pages: Array<{ text: string; lowest: number; unreadable: boolean }> = [];
  let charCount = 0;

  try {
    if (document.numPages > 50) throw new Error("PDF 页数超过 50 页上限");
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const text = extractLayoutText(textContent);
      charCount += text.trim().length;
      if (charCount > MAX_MATERIAL_CHARS) throw tooMuchText();
      // 空白页（分页符、封底）没有可识别的内容，不能因此把整份文本 PDF 当成扫描件。
      pages.push({ text, lowest: lowestText(textContent.items), unreadable: !text.trim() && await pageHasUnreadableContent(page, OPS) });
    }
  } finally {
    await loadingTask.destroy();
  }

  const texts = withoutRunningEdges(pages.map(({ text }) => text), pages.map(({ lowest }) => lowest));
  return pages.map(({ unreadable }, index) => ({ text: texts[index]!, unreadable }));
}

async function parseDocx(filename: string, content: Buffer): Promise<string> {
  try {
    if (!docxUnpacksTooLarge(content)) return await docxText(content);
  } catch (error: unknown) {
    throw readableParseError("docx", filename, content, error);
  }
  throw unpacksTooLarge(filename);
}

function unpacksTooLarge(filename: string): Error {
  return new Error(`“${filename}”展开后的内容太多，请拆分成几份再添加`);
}

function tooMuchText(): Error {
  return new Error(`材料文本超过 ${MAX_MATERIAL_CHARS.toLocaleString()} 字符，请拆分后上传`);
}

// Windows 记事本 / Git autocrlf 产出 CRLF，统一成 LF 才能按段落分块、匹配多段选区；
// 无 BOM 的 UTF-16 或二进制内容会带 NUL，直接拒绝，避免污染材料与导出包。
// 无 BOM 的旧编码按系统区域选择顺序（见 legacy-text-decoding.ts）。
function decodeText(content: Buffer): string {
  const text = decodeTextBytes(content).replace(/\r\n?/gu, "\n");
  if (text.includes("\u0000")) throw new Error("无法识别文本文件编码");
  return text;
}

function splitPart(label: string, text: string): Array<{ label: string; text: string }> {
  if (text.length <= MAX_CHUNK_CHARS) return [{ label, text }];
  const paragraphs = text.split(/\n{2,}/u).map((value) => value.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs.length ? paragraphs : [text]) {
    if (paragraph.length > MAX_CHUNK_CHARS) {
      if (current) { chunks.push(current); current = ""; }
      chunks.push(...splitLongParagraph(paragraph, MAX_CHUNK_CHARS));
    } else if (!current || current.length + paragraph.length + 2 <= MAX_CHUNK_CHARS) {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    } else {
      chunks.push(current);
      current = paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks.map((chunk, index) => ({
    label: chunks.length === 1 ? label : `${label}（${index + 1}/${chunks.length}）`,
    text: chunk,
  }));
}
