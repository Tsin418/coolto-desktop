import { createRequire } from "node:module";

import { ensurePdfEnvironment } from "../files/pdfjs-environment.js";

const nodeRequire = createRequire(import.meta.url);

const A4_WIDTH_POINTS = 595.28;
const A4_HEIGHT_POINTS = 841.89;
const PAGE_SIZE_TOLERANCE_POINTS = 1;

export interface ResumePdfPostflightResult {
  valid: boolean;
  pageCount: number;
  widthPoints: number;
  heightPoints: number;
  isA4Portrait: boolean;
  hasTextLayer: boolean;
  extractedText: string;
  embeddedFontNames: string[];
  missingFontNames: string[];
  cjkFontNames: string[];
  latinFontNames: string[];
  hasLatinResumeFont: boolean;
  hasCjkResumeFont: boolean;
  violations: string[];
}

interface ResolvedPdfFont {
  name?: string;
  missingFile?: boolean;
}

function unique(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

export function containsLatinOrDigit(value: string): boolean {
  return /[A-Za-z0-9]/u.test(value);
}

export async function inspectResumePdf(
  input: Uint8Array,
): Promise<ResumePdfPostflightResult> {
  await ensurePdfEnvironment();
  const { getDocument } = nodeRequire(
    "pdfjs-dist/legacy/build/pdf.mjs",
  ) as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  const bytes = new Uint8Array(input);
  const document = await getDocument({ data: bytes }).promise;
  const pageCount = document.numPages;
  const texts: string[] = [];
  const fonts = new Map<string, ResolvedPdfFont>();
  const cjkFontNames: string[] = [];
  const latinFontNames: string[] = [];
  let widthPoints = 0;
  let heightPoints = 0;
  for (let number = 1; number <= pageCount; number += 1) {
    const page = await document.getPage(number);
    if (number === 1) ({ width: widthPoints, height: heightPoints } = page.getViewport({ scale: 1 }));
    const textContent = await page.getTextContent();
    // Resolving the operator list populates commonObjs with the actual PDF font
    // resources. Chromium writes resources into compressed object streams, so a
    // raw `/BaseFont` regex is not reliable for printToPDF output.
    await page.getOperatorList();
    texts.push(textContent.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    for (const item of textContent.items) {
      if (!("str" in item) || !item.str) continue;
      const font = fonts.get(item.fontName) ?? page.commonObjs.get(item.fontName) as ResolvedPdfFont;
      fonts.set(item.fontName, font);
      const name = font.name ?? item.fontName;
      if (/[\u3400-\u9fff\uf900-\ufaff]/u.test(item.str)) cjkFontNames.push(name);
      if (containsLatinOrDigit(item.str)) latinFontNames.push(name);
    }
  }
  const extractedText = texts.join(" ").replace(/\s+/g, " ").trim();
  const missingFontNames = unique(
    Array.from(fonts.values())
      .filter((font) => font.missingFile)
      .map((font) => font.name ?? "unknown"),
  );
  const embeddedFontNames = unique(
    Array.from(fonts.values())
      .filter((font) => !font.missingFile)
      .map((font) => font.name ?? "")
      .filter(Boolean),
  );
  const uniqueCjkFontNames = unique(cjkFontNames);
  const uniqueLatinFontNames = unique(latinFontNames);
  const hasLatinResumeFont =
    uniqueLatinFontNames.length > 0 &&
    uniqueLatinFontNames.every((name) =>
      /LiberationSerif/i.test(name),
    );
  const hasCjkResumeFont =
    uniqueCjkFontNames.length > 0 &&
    uniqueCjkFontNames.every((name) => /NotoSerifSC/i.test(name));
  const isA4Portrait =
    Math.abs(widthPoints - A4_WIDTH_POINTS) <= PAGE_SIZE_TOLERANCE_POINTS &&
    Math.abs(heightPoints - A4_HEIGHT_POINTS) <= PAGE_SIZE_TOLERANCE_POINTS;
  const violations: string[] = [];
  if (pageCount !== 1) violations.push("pdf_page_count");
  if (!isA4Portrait) violations.push("pdf_page_size");
  if (!extractedText) violations.push("pdf_text_layer_missing");
  if (missingFontNames.length) violations.push("pdf_font_resource_missing");
  if (uniqueLatinFontNames.length && !hasLatinResumeFont) {
    violations.push("pdf_latin_font_mismatch");
  }
  if (uniqueCjkFontNames.length && !hasCjkResumeFont) {
    violations.push("pdf_cjk_font_mismatch");
  }
  document.cleanup();
  return {
    valid: violations.length === 0,
    pageCount,
    widthPoints,
    heightPoints,
    isA4Portrait,
    hasTextLayer: Boolean(extractedText),
    extractedText,
    embeddedFontNames,
    missingFontNames,
    cjkFontNames: uniqueCjkFontNames,
    latinFontNames: uniqueLatinFontNames,
    hasLatinResumeFont,
    hasCjkResumeFont,
    violations,
  };
}
