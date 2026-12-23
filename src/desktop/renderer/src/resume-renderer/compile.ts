import {
  RESUME_LAYOUT_TOLERANCE_PX,
  type ResumeCompileResult,
  type ResumeCompileViolation,
} from "../../../../resume/compiler-types";
import { isEnlargedResumeLayout, withDefaultResumeLayout } from "../../../../resume/layout-text-size";
import type { ResumeStructure } from "../../../../resume/types";
import { resolveTailPolicy, type ResumeTailPolicy } from "../../../../resume/tail-policy";
import { measureResumeDom, type ResumeDomMeasurement } from "./dom-measurement";
import { settleResumeFontLoads, waitForResumeFonts } from "./font-readiness";
import { renderResume } from "./render-dom";
import {
  effectiveTargetBand,
  requireResumeTemplate,
  resolveResumeTemplate,
  type ResumeTemplateManifestEntry,
} from "./template";

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function round(value: number): number {
  return Number(value.toFixed(4));
}

function appendLayoutViolations(
  violations: ResumeCompileViolation[],
  measurement: ReturnType<typeof measureResumeDom>,
  contentUsageRatio: number,
  minimum: number,
  maximum: number,
): void {
  if (measurement.pageCount > 1) {
    violations.push({
      code: "multiple_pages",
      message: `Resume requires ${measurement.pageCount} pages.`,
    });
  }
  if (measurement.overflowPx > RESUME_LAYOUT_TOLERANCE_PX) {
    violations.push({
      code: "page_overflow",
      message: `Resume overflows the A4 content box by ${measurement.overflowPx.toFixed(1)}px.`,
    });
  }
  if (contentUsageRatio < minimum) {
    violations.push({
      code: "page_underfilled",
      message: `Resume uses ${(contentUsageRatio * 100).toFixed(1)}% of the content box; minimum is ${(minimum * 100).toFixed(1)}%.`,
    });
  }
  if (measurement.usageRatio > maximum) {
    violations.push({
      code: "page_overfilled",
      message: `Resume uses ${(measurement.usageRatio * 100).toFixed(1)}% of the content box; maximum is ${(maximum * 100).toFixed(1)}%.`,
    });
  }
}

async function measureContent(
  root: HTMLElement,
  structure: ResumeStructure,
  template: ResumeTemplateManifestEntry,
  tailPolicy: ResumeTailPolicy,
): Promise<ResumeDomMeasurement> {
  const page = renderResume(root, structure, template);
  await nextFrame();
  await waitForResumeFonts(page, template).catch(() => undefined);
  await nextFrame();
  return measureResumeDom(page, tailPolicy, structure.language);
}

/** Bullets and page share of the default layout; pages and overflow of the one that is printed. */
function contentOnPrintedPage(content: ResumeDomMeasurement, printed: ResumeDomMeasurement): ResumeDomMeasurement {
  const usedHeightPx = Math.min(content.usedHeightPx, printed.usedHeightPx);
  return {
    ...content,
    pageCount: printed.pageCount,
    overflowPx: printed.overflowPx,
    usedHeightPx,
    usageRatio: Math.min(content.usageRatio, printed.usageRatio),
    violations: [
      ...content.violations,
      ...printed.violations.filter(({ code }) => code !== "bullet_tail_too_short" &&
        !content.violations.some((known) => known.code === code)),
    ],
  };
}

export async function compileResume(
  root: HTMLElement,
  structure: ResumeStructure,
  fixtureId?: string,
): Promise<ResumeCompileResult> {
  const fallbackTemplate = requireResumeTemplate("resume-standard");
  const template = resolveResumeTemplate(structure);
  const selectedTemplate = template ?? fallbackTemplate;
  const targetBand = effectiveTargetBand(
    selectedTemplate,
    structure.layout_target_band,
  );
  const tailPolicy = resolveTailPolicy(structure.tail_policy_version);
  const violations: ResumeCompileViolation[] = [];
  if (!template) {
    violations.push({
      code: "profile_mismatch",
      message: "Resume template profile/version/hash does not match the App manifest.",
    });
  }
  // Larger letters are no more content: that is judged at the default layout. Drawn first, because
  // the page left in the window is the one that gets printed.
  const content = isEnlargedResumeLayout(structure)
    ? await measureContent(root, withDefaultResumeLayout(structure), selectedTemplate, tailPolicy) : undefined;
  const page = renderResume(root, structure, selectedTemplate);
  await nextFrame();
  let fontsReady = false;
  let loadedFontFamilies: string[] = [];
  try {
    const fontResult = await waitForResumeFonts(page, selectedTemplate);
    fontsReady = fontResult.ready;
    loadedFontFamilies = fontResult.loadedFamilies;
  } catch {
    fontsReady = false;
  }
  if (!fontsReady) {
    violations.push({
      code: "font_unavailable",
      message: "Required resume fonts were not loaded by Chromium.",
    });
  }
  await nextFrame();
  await nextFrame();
  const printed = measureResumeDom(page, tailPolicy, structure.language);
  const measurement = content ? contentOnPrintedPage(content, printed) : printed;
  // compileForPdf prints right after this result; nothing may still be loading.
  await settleResumeFontLoads();
  violations.push(...measurement.violations);
  appendLayoutViolations(
    violations,
    printed,
    measurement.usageRatio,
    targetBand.minimum,
    targetBand.maximum,
  );
  return {
    ...(fixtureId ? { fixtureId } : {}),
    templateId: selectedTemplate.template_id,
    profileVersion: selectedTemplate.profile_version,
    profileHash: selectedTemplate.profile_hash,
    qualified: violations.length === 0,
    fontsReady,
    loadedFontFamilies,
    observedAt: new Date().toISOString(),
    viewport: {
      widthPx: round(window.innerWidth),
      heightPx: round(window.innerHeight),
      devicePixelRatio: round(window.devicePixelRatio),
    },
    pageCount: measurement.pageCount,
    overflowPx: round(measurement.overflowPx),
    usedHeightPx: round(measurement.usedHeightPx),
    availableHeightPx: round(measurement.availableHeightPx),
    bodyLineHeightPx: round(measurement.bodyLineHeightPx),
    bodyFontSizePx: round(measurement.bodyFontSizePx),
    usageRatio: round(measurement.usageRatio),
    ...(content ? { printedUsageRatio: round(printed.usageRatio) } : {}),
    effectiveTargetBand: targetBand,
    bullets: measurement.bullets,
    violations,
  };
}
