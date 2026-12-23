import type { ResumeCompileResult } from "./compiler-types.js";
import { RESUME_LAYOUT_TOLERANCE_PX } from "./compiler-types.js";
import {
  defaultResumeBodyLineHeight,
  resumeLineSpacingPercent,
  withResumeLineSpacing,
} from "./layout-line-spacing.js";
import type { ResumeLayoutTuning, ResumeStructure, ResumeTemplateId } from "./types.js";

export const RESUME_TEXT_SIZE_DEFAULT_PERCENT = 100;
export const RESUME_TEXT_SIZE_STEP_PERCENT = 1;
/** Larger body text no longer looks like an ordinary resume. */
const MAXIMUM_BODY_PT = 12;

/** Body size of the template file, and the scale every new resume starts with (10.5 pt, 五号). */
const BODY: Record<ResumeTemplateId, { pt: number; defaultScale: number }> = {
  "resume-standard": { pt: 9.75, defaultScale: 10.5 / 9.75 },
  "resume-sparse": { pt: 11.25, defaultScale: 1 },
};

const body = (templateId: ResumeTemplateId | undefined) => BODY[templateId ?? "resume-standard"];

export function defaultResumeLayoutTuning(templateId: ResumeTemplateId | undefined): ResumeLayoutTuning {
  return {
    body_font_scale: body(templateId).defaultScale,
    body_line_height: defaultResumeBodyLineHeight(templateId),
    section_gap_scale: 1,
    item_gap_scale: 1,
    bullet_gap_scale: 1,
  };
}

export function maximumResumeBodyScale(templateId: ResumeTemplateId | undefined): number {
  return MAXIMUM_BODY_PT / body(templateId).pt;
}

export function maximumResumeTextSizePercent(templateId: ResumeTemplateId | undefined): number {
  const { pt, defaultScale } = body(templateId);
  return Math.floor((MAXIMUM_BODY_PT / (pt * defaultScale)) * 100);
}

/** 100 is the size every resume starts with; older drafts with smaller text count as 100 too. */
export function resumeTextSizePercent(
  structure: Pick<ResumeStructure, "layout_template_id" | "layout_tuning">,
): number {
  const { defaultScale } = body(structure.layout_template_id);
  const scale = structure.layout_tuning?.body_font_scale ?? defaultScale;
  return Math.min(
    maximumResumeTextSizePercent(structure.layout_template_id),
    Math.max(RESUME_TEXT_SIZE_DEFAULT_PERCENT, Math.round((scale / defaultScale) * 100)),
  );
}

export function clampResumeTextSizePercent(value: number, templateId: ResumeTemplateId | undefined): number {
  const rounded = Number.isFinite(value) ? Math.round(value) : RESUME_TEXT_SIZE_DEFAULT_PERCENT;
  return Math.min(maximumResumeTextSizePercent(templateId), Math.max(RESUME_TEXT_SIZE_DEFAULT_PERCENT, rounded));
}

export interface ResumeLayoutPercents {
  spacingPercent: number;
  /** Left out, the text keeps its size. */
  textSizePercent?: number;
}

/** Both at 100 % is the layout every resume starts with, gaps included. */
export function withResumeLayout(source: ResumeStructure, input: ResumeLayoutPercents): ResumeStructure {
  const { textSizePercent, spacingPercent } = input;
  const spaced = withResumeLineSpacing(source, spacingPercent);
  if (textSizePercent === undefined) return spaced;
  const sized = withResumeTextSize(spaced, textSizePercent);
  return textSizePercent === 100 && spacingPercent === 100 ? withDefaultResumeLayout(source) : sized;
}

export function withResumeTextSize(source: ResumeStructure, percent: number): ResumeStructure {
  const maximum = maximumResumeTextSizePercent(source.layout_template_id);
  if (!Number.isInteger(percent) || percent < RESUME_TEXT_SIZE_DEFAULT_PERCENT || percent > maximum) {
    throw new Error(`简历字号必须是 ${RESUME_TEXT_SIZE_DEFAULT_PERCENT}%–${maximum}% 之间的整数`);
  }
  return { ...source, layout_tuning: {
    ...(source.layout_tuning ?? defaultResumeLayoutTuning(source.layout_template_id)),
    body_font_scale: body(source.layout_template_id).defaultScale * percent / 100,
  } };
}

export function withDefaultResumeLayout(source: ResumeStructure): ResumeStructure {
  return { ...structuredClone(source), layout_tuning: defaultResumeLayoutTuning(source.layout_template_id) };
}

/** Larger text or spacing than a resume starts with: it fills the page without adding content. */
export function isEnlargedResumeLayout(
  structure: Pick<ResumeStructure, "layout_template_id" | "layout_tuning">,
): boolean {
  const tuning = structure.layout_tuning;
  return Boolean(tuning) && (
    resumeTextSizePercent(structure) > 100 ||
    resumeLineSpacingPercent(structure) > 100 ||
    tuning!.section_gap_scale > 1 || tuning!.item_gap_scale > 1 || tuning!.bullet_gap_scale > 1);
}

/** The page as it is printed, not the share its content is judged by. */
export function printedUsageRatio(result: Pick<ResumeCompileResult, "usageRatio" | "printedUsageRatio">): number {
  return result.printedUsageRatio ?? result.usageRatio;
}

export function printsOnOnePage(result: ResumeCompileResult): boolean {
  return result.pageCount === 1 &&
    result.overflowPx <= RESUME_LAYOUT_TOLERANCE_PX &&
    printedUsageRatio(result) <= result.effectiveTargetBand.maximum;
}
