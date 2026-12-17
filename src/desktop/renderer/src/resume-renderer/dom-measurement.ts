import {
  RESUME_LAYOUT_TOLERANCE_PX,
  type ResumeBulletMeasurement,
  type ResumeCompileViolation,
} from "../../../../resume/compiler-types";
import type { ResumeTailPolicy } from "../../../../resume/tail-policy";
import { measureResumeBullets } from "./bullet-measurement";

export interface ResumeDomMeasurement {
  pageCount: number;
  overflowPx: number;
  usedHeightPx: number;
  availableHeightPx: number;
  bodyLineHeightPx: number;
  bodyFontSizePx: number;
  usageRatio: number;
  bullets: ResumeBulletMeasurement[];
  violations: ResumeCompileViolation[];
}

export interface ResumePageGeometry {
  nodesPresent: boolean;
  valid: boolean;
  pageCount: number;
  overflowPx: number;
  usedHeightPx: number;
  availableHeightPx: number;
  bodyLineHeightPx: number;
  bodyFontSizePx: number;
  usageRatio: number;
}

function lastMeaningfulBottom(
  content: HTMLElement,
  contentTop: number,
  layoutScale: number,
): number {
  const bottoms = Array.from(content.children)
    .filter(
      (candidate): candidate is HTMLElement => candidate instanceof HTMLElement,
    )
    .filter(
      (candidate) =>
        (candidate.textContent ?? "").trim() ||
        candidate.querySelector("img,svg,canvas"),
    )
    .map((candidate) =>
      (candidate.getBoundingClientRect().bottom - contentTop) / layoutScale)
    .filter((value) => Number.isFinite(value) && value >= 0);
  return bottoms.length ? Math.max(...bottoms) : 0;
}

export function measureResumeDom(
  page: HTMLElement,
  policy: ResumeTailPolicy,
  language: string,
): ResumeDomMeasurement {
  const geometry = measureResumePageGeometry(page);
  if (!geometry.nodesPresent) {
    return {
      pageCount: 1,
      overflowPx: 0,
      usedHeightPx: 0,
      availableHeightPx: 0,
      bodyLineHeightPx: measureBodyLineHeight(page),
      bodyFontSizePx: measureBodyFontSize(page),
      usageRatio: 0,
      bullets: [],
      violations: [
        {
          code: "missing_measurement_nodes",
          message: "Resume measurement nodes are missing.",
        },
      ],
    };
  }
  const bulletResult = measureResumeBullets(page, policy, language);
  const violations = [...bulletResult.violations];
  if (!geometry.valid) {
    violations.push({
      code: "invalid_page_geometry",
      message: "Resume page has invalid DOM geometry.",
    });
  }
  return {
    ...geometry,
    bullets: bulletResult.bullets,
    violations,
  };
}

/**
 * `layoutScale` is the CSS transform scale of an ancestor (the editor zooms the
 * page); client rects are divided by it so every value stays in layout px.
 */
export function measureResumePageGeometry(
  page: HTMLElement,
  layoutScale = 1,
): ResumePageGeometry {
  const box = page.querySelector<HTMLElement>(".resume-document-content-box");
  const content = page.querySelector<HTMLElement>(".resume-document-content");
  if (!box || !content) {
    return {
      nodesPresent: false,
      valid: false,
      pageCount: 1,
      overflowPx: 0,
      usedHeightPx: 0,
      availableHeightPx: 0,
      bodyLineHeightPx: measureBodyLineHeight(page),
      bodyFontSizePx: measureBodyFontSize(page),
      usageRatio: 0,
    };
  }
  const availableHeightPx = box.clientHeight;
  const bodyLineHeightPx = measureBodyLineHeight(page);
  const bodyFontSizePx = measureBodyFontSize(content);
  const contentTop = box.getBoundingClientRect().top;
  const usedHeightPx = lastMeaningfulBottom(content, contentTop, layoutScale);
  const scrollHeight = box.scrollHeight;
  const overflowPx = Math.max(0, scrollHeight - availableHeightPx);
  const pageCount = Math.max(
    1,
    Math.ceil(
      Math.max(0, scrollHeight - RESUME_LAYOUT_TOLERANCE_PX) /
        Math.max(1, availableHeightPx),
    ),
  );
  const usageRatio = availableHeightPx > 0 ? usedHeightPx / availableHeightPx : 0;
  const valid = [
    availableHeightPx,
    usedHeightPx,
    scrollHeight,
    overflowPx,
    usageRatio,
  ].every(Number.isFinite) && availableHeightPx > 0;
  return {
    nodesPresent: true,
    valid,
    pageCount,
    overflowPx,
    usedHeightPx,
    availableHeightPx,
    bodyLineHeightPx,
    bodyFontSizePx,
    usageRatio,
  };
}

function measureBodyFontSize(element: HTMLElement): number {
  const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 0;
}

function measureBodyLineHeight(page: HTMLElement): number {
  const style = getComputedStyle(page);
  const lineHeight = Number.parseFloat(style.lineHeight);
  if (Number.isFinite(lineHeight) && lineHeight > 0) return lineHeight;
  const fontSize = Number.parseFloat(style.fontSize);
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize * 1.2 : 0;
}
