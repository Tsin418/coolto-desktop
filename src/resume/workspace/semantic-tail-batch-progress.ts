import type { MeasuredSemanticTailCandidate } from
  "./semantic-tail-rewrite-measurement.js";
import type { SemanticTailRewriteInput } from
  "./semantic-tail-rewrite-types.js";
import { updateTailReflowProgress } from "./tail-reflow-progress.js";
import {
  tailGrowthFingerprint,
  type TailRepairProgressState,
} from "./tail-repair-state.js";
import type { ResumeWorkspace } from "./types.js";

/** Applied targets keep their budget; every other target is a rejection. */
export function semanticTailBatchProgress(input: {
  workspace: ResumeWorkspace;
  inputs: readonly SemanticTailRewriteInput[];
  selectedIds: ReadonlySet<string>;
  workingById: ReadonlyMap<string, MeasuredSemanticTailCandidate>;
}): TailRepairProgressState {
  const failedIds = new Set(input.workspace.compileResult.bullets
    .filter((bullet) => !bullet.passed)
    .map((bullet) => bullet.bulletId));
  return updateTailReflowProgress(
    input.workspace.tailRepairProgress,
    input.inputs.map((entry) => {
      const applied = input.selectedIds.has(entry.bulletId);
      const working = input.workingById.get(entry.bulletId);
      return {
        bulletId: entry.bulletId,
        applied,
        rewriteFingerprint: tailGrowthFingerprint(
          entry.candidates.map((candidate) => candidate.revisedText).join("\n"),
        ),
        ...(!applied
          ? {
            rejectedRewrite: entry.candidates.at(-1)?.revisedText ?? "",
            ...(working
              ? {
                workingText: working.revisedText,
                workingLineCount: working.lineCount,
                workingLastLineRatio: working.lastLineRatio,
                ...(working.lengthBudget
                  ? { workingLengthBudget: working.lengthBudget }
                  : {}),
              }
              : {}),
          }
          : {}),
      };
    }),
    failedIds,
  );
}
