import type { ResumePdfPostflightResult } from "../pdf-postflight.js";
import { inspectResumePdf } from "../pdf-postflight.js";
import { presentResumeItemPieces } from "../render/item-presentation.js";
import type { ResumeStructure } from "../types.js";
import { ResumePdfExportError } from "./errors.js";

/** One piece of text the renderer prints, as the PDF text must contain it. */
interface ExpectedFragment {
  text: string;
  /** Section headings print with CSS `text-transform: uppercase`. */
  anyCase: boolean;
}

export async function verifyResumePdfIntegrity(
  pdf: Uint8Array,
  structure: ResumeStructure,
  /** The user agreed to a resume of more pages; its text is still checked in full. */
  options: { anyPageCount?: boolean } = {},
): Promise<ResumePdfPostflightResult> {
  const postflight = await inspectResumePdf(pdf);
  const violations = postflight.violations.filter((code) => !options.anyPageCount || code !== "pdf_page_count");
  const missingFragments = missingPdfTextFragments(
    postflight.extractedText,
    structure,
  );
  if (violations.length || missingFragments.length) {
    const reasons = [
      ...violations,
      ...missingFragments.map((value) => `pdf_text_missing:${value.slice(0, 30)}`),
    ];
    throw new ResumePdfExportError(
      "resume_pdf_integrity_failed",
      `PDF postflight failed: ${reasons.join(", ")}`,
    );
  }
  return postflight;
}

export function missingPdfTextFragments(
  extractedText: string,
  structure: ResumeStructure,
): string[] {
  const actual = normalizeVisibleText(extractedText);
  const actualAnyCase = actual.toUpperCase();
  return expectedVisibleFragments(structure)
    .filter(({ text, anyCase }) => {
      const expected = normalizeVisibleText(text);
      return anyCase
        ? !actualAnyCase.includes(expected.toUpperCase())
        : !actual.includes(expected);
    })
    .map(({ text }) => text);
}

function expectedVisibleFragments(structure: ResumeStructure): ExpectedFragment[] {
  const fragments = new Map<string, ExpectedFragment>();
  const add = (value: string | null | undefined, anyCase = false): void => {
    const text = visibleMarkdownText(value ?? "").trim();
    if (!text) return;
    const known = fragments.get(text);
    // A heading that is also body text must match exactly there.
    fragments.set(text, { text, anyCase: anyCase && (known?.anyCase ?? true) });
  };
  add(structure.contact?.name);
  add(structure.contact?.phone);
  add(structure.contact?.email);
  add(structure.contact?.location);
  add(structure.contact?.linkedin);
  add(structure.contact?.github);
  add(structure.contact?.website);
  for (const section of structure.sections) {
    add(section.heading, true);
    for (const item of section.items) {
      for (const piece of presentResumeItemPieces(item, section.type, structure.language)) {
        add(piece);
      }
      if (section.type !== "education" && section.type !== "experience") {
        add(item.raw_text);
      }
      for (const bullet of item.bullets) add(bullet.text);
    }
  }
  return [...fragments.values()];
}

function visibleMarkdownText(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
    .replace(/<[^>]+>/gu, "")
    .replace(/[*_`~]/gu, "");
}

/** Whitespace and code points that print nothing (U+00AD, U+200B, U+FE0F...) never reach PDF text. */
function normalizeVisibleText(value: string): string {
  return visibleMarkdownText(value)
    .normalize("NFKC")
    .replace(/[\s\p{Default_Ignorable_Code_Point}]+/gu, "");
}
