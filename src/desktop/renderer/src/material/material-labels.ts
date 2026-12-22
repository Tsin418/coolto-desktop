import { translate } from "../i18n/locale";

const TYPES: Record<string, string> = {
  pdf: "PDF", scanned_pdf: "扫描版 PDF", docx: "Word 文档", text: "纯文本", markdown: "Markdown",
  png: "PNG 图片", jpg: "JPG 图片", jpeg: "JPG 图片",
};

export function materialTypeLabel(mediaKind: string): string {
  return translate(TYPES[mediaKind] ?? "其他文件");
}
