import type { ResumeCompileResult } from "./compiler-types.js";
import {
  RESUME_LINE_SPACING_DEFAULT_PERCENT,
  RESUME_LINE_SPACING_MIN_PERCENT,
} from "./layout-line-spacing.js";
import {
  defaultResumeLayoutTuning,
  isEnlargedResumeLayout,
  maximumResumeTextSizePercent,
  printsOnOnePage,
  withDefaultResumeLayout,
  withResumeLayout,
} from "./layout-text-size.js";
import type { ResumeStructure } from "./types.js";
import type { ResumeCompiler } from "./workspace/compiler-port.js";

const STEPS = 20;
/** At the last step. Text, lines and gaps grow together, so no page is only spread out or only large. */
const LARGEST = { spacingPercent: 125, sectionGap: 2.5, itemGap: 4, bulletGap: 3 };

export interface FittedResumeLayout {
  structure: ResumeStructure;
  compileResult: ResumeCompileResult;
}

/**
 * The largest layout in which the text still stands on one page; text that is too long for the
 * default layout gets tighter lines instead. Undefined when even those do not make it fit.
 */
export async function fitResumeLayout(
  compiler: ResumeCompiler,
  source: ResumeStructure,
): Promise<FittedResumeLayout | undefined> {
  const measure = async (structure: ResumeStructure): Promise<FittedResumeLayout> =>
    ({ structure, compileResult: await compiler.compile(structure) });
  let best = await measure(withDefaultResumeLayout(source));
  if (!printsOnOnePage(best.compileResult)) return tighterLayout(measure, source);
  let fits = 0;
  let tooLarge = STEPS + 1;
  let next = STEPS;
  while (tooLarge - fits > 1) {
    const candidate = await measure(enlargedLayout(source, next));
    if (printsOnOnePage(candidate.compileResult)) {
      fits = next;
      best = candidate;
    } else tooLarge = next;
    next = Math.floor((fits + tooLarge) / 2);
  }
  return best;
}

async function tighterLayout(
  measure: (structure: ResumeStructure) => Promise<FittedResumeLayout>,
  source: ResumeStructure,
): Promise<FittedResumeLayout | undefined> {
  for (let percent = RESUME_LINE_SPACING_DEFAULT_PERCENT - 2; percent >= RESUME_LINE_SPACING_MIN_PERCENT; percent -= 2) {
    const candidate = await measure(withResumeLayout(withDefaultResumeLayout(source), { spacingPercent: percent }));
    if (printsOnOnePage(candidate.compileResult)) return candidate;
  }
  return undefined;
}

function enlargedLayout(source: ResumeStructure, step: number): ResumeStructure {
  const share = step / STEPS;
  const between = (to: number, from = 1): number => Number((from + (to - from) * share).toFixed(4));
  const sized = withResumeLayout(source, {
    textSizePercent: Math.round(between(maximumResumeTextSizePercent(source.layout_template_id), 100)),
    spacingPercent: Math.round(between(LARGEST.spacingPercent, 100)),
  });
  return { ...sized, layout_tuning: {
    ...sized.layout_tuning!,
    section_gap_scale: between(LARGEST.sectionGap),
    item_gap_scale: between(LARGEST.itemGap),
    bullet_gap_scale: between(LARGEST.bulletGap),
  } };
}

/**
 * Compiles text the assistant wrote. A layout enlarged for less content goes back to the default
 * when the new text does not fit it; the text is never cut to keep the letters large.
 */
export async function compileWithFittingLayout(
  compiler: ResumeCompiler,
  /** Its layout is changed in place when it has to go back. */
  structure: ResumeStructure,
): Promise<ResumeCompileResult> {
  const compileResult = await compiler.compile(structure);
  if (!isEnlargedResumeLayout(structure) || printsOnOnePage(compileResult)) return compileResult;
  structure.layout_tuning = defaultResumeLayoutTuning(structure.layout_template_id);
  return compiler.compile(structure);
}
