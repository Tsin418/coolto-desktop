import { watch, type Ref } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import { RESUME_LAYOUT_TOLERANCE_PX } from "../../../../resume/compiler-types";
import {
  maximumSafePercent,
  maximumSafeResumeLineSpacingPercent,
  scaledResumeBodyLineHeight,
} from "../../../../resume/layout-line-spacing";
import {
  RESUME_TEXT_SIZE_DEFAULT_PERCENT,
  maximumResumeTextSizePercent,
  printedUsageRatio,
  withResumeTextSize,
} from "../../../../resume/layout-text-size";
import {
  measureResumePageGeometry,
  type ResumePageGeometry,
} from "../resume-renderer/dom-measurement";
import { applyResumeTemplateStyle, type ResumeTemplateManifestEntry } from
  "../resume-renderer/template";

export function useResumeLineSpacingPreview(input: {
  root: Ref<HTMLElement | undefined>;
  draft: () => ResumeDraftDetail;
  percent: () => number;
  onMaximum: (value: number) => void;
  /** Left out where only the spacing can be changed. */
  textPercent?: () => number;
  onTextMaximum?: (value: number) => void;
}) {
  let template: ResumeTemplateManifestEntry | undefined;

  watch(() => [input.percent(), input.textPercent?.()], () => apply());

  function setTemplate(value: ResumeTemplateManifestEntry): void {
    template = value;
  }

  function apply(): void {
    const frame = input.root.value?.querySelector<HTMLElement>(
      ".resume-document-frame",
    );
    if (!frame || !template) return;
    show(frame, input.percent(), input.textPercent?.());
  }

  function show(frame: HTMLElement, percent: number, textPercent: number | undefined): void {
    if (textPercent !== undefined) {
      const structure = input.draft().structure;
      applyResumeTemplateStyle(frame, template!, withResumeTextSize(structure, textPercent).layout_tuning);
    }
    frame.style.setProperty(
      "--resume-body-line-height",
      String(scaledResumeBodyLineHeight(template!.styles.body.line_height, percent)),
    );
  }

  function refreshMaximum(): void {
    const frame = input.root.value?.querySelector<HTMLElement>(
      ".resume-document-frame",
    );
    const page = frame?.querySelector<HTMLElement>(".resume-document-page");
    if (!frame || !page || !template) return;
    const scale = layoutScale(frame);
    const compilerGap = compilerUsageGap(
      printedUsageRatio(input.draft().compileResult),
      measureResumePageGeometry(page, scale),
    );
    const measured = (percent: number, textPercent: number | undefined) => {
      show(frame, percent, textPercent);
      const visible = measureResumePageGeometry(page, scale);
      return { ...visible, usageRatio: visible.usageRatio + compilerGap };
    };
    const limits = {
      maximumUsageRatio:
        input.draft().compileResult.effectiveTargetBand.maximum,
      layoutTolerancePx: RESUME_LAYOUT_TOLERANCE_PX,
    };
    const maximum = maximumSafeResumeLineSpacingPercent({
      ...limits, measure: (percent) => measured(percent, input.textPercent?.()),
    });
    const textMaximum = input.onTextMaximum && maximumSafePercent({
      ...limits,
      from: RESUME_TEXT_SIZE_DEFAULT_PERCENT,
      to: maximumResumeTextSizePercent(input.draft().structure.layout_template_id),
      measure: (textPercent) => measured(input.percent(), textPercent),
    });
    apply();
    input.onMaximum(maximum);
    if (textMaximum !== undefined) input.onTextMaximum?.(textMaximum);
  }

  return { setTemplate, apply, refreshMaximum };
}

/**
 * How much more of the page the compiler counts than this window shows. Line heights snap to the
 * monitor's pixels here and to scale 1 in the compiler; the difference stays the same at every
 * spacing, give or take a pixel. Measure the page as drawn, before trying other spacings.
 */
function compilerUsageGap(compiledUsageRatio: number, drawn: ResumePageGeometry): number {
  const pixel = RESUME_LAYOUT_TOLERANCE_PX / Math.max(1, drawn.availableHeightPx);
  const gap = compiledUsageRatio - drawn.usageRatio;
  return gap > pixel ? gap + pixel : 0;
}

/** The editor zooms the page with `transform: scale()`; measure in layout px. */
function layoutScale(frame: HTMLElement): number {
  const layoutWidth = Number.parseFloat(getComputedStyle(frame).width);
  const scale = frame.getBoundingClientRect().width / layoutWidth;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}
