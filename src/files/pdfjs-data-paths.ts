import { dirname, join, sep } from "node:path";

/**
 * pdf.js 在 Node 端用 fs.readFile 读取预置 CMap 与标准字体；未提供时，
 * 使用非嵌入中文字体（如 STSong-Light + UniGB-UCS2-H）的 PDF 整页文本
 * 提取为空，被误判为扫描件。pdf.js 要求目录以 "/" 结尾，Windows 上
 * 反斜杠结尾会被拒绝，因此统一转换为正斜杠（Node 与 asar 均接受）。
 */
export interface PdfjsDataOptions {
  cMapUrl: string;
  cMapPacked: true;
  standardFontDataUrl: string;
}

export function pdfjsDataOptions(resolvePackage: (id: string) => string): PdfjsDataOptions {
  const root = dirname(resolvePackage("pdfjs-dist/package.json"));
  return {
    cMapUrl: directoryUrl(join(root, "cmaps")),
    cMapPacked: true,
    standardFontDataUrl: directoryUrl(join(root, "standard_fonts")),
  };
}

export function directoryUrl(path: string): string {
  return `${path.split(sep).join("/").replace(/\/+$/u, "")}/`;
}
