import type { ResumeWorkspace } from "./types.js";
import { initialMaterialQuestion } from "./material-question.js";
import { factNeutralClosureActive } from "./first-generation-policy.js";
import { allEvidenceWritten } from "./evidence-assessment-candidates.js";
import { resumeGenerationStrategy } from "../source-strategy.js";
import { stopFactNeutralClosure } from "./fact-neutral-stall.js";

export const MAX_ZERO_GROWTH_ROUNDS = 2;

/**
 * Writes that can only make the page fuller. With every fact already in the draft, asking for
 * more lines per experience is the same task: without this count a thin profile was asked for
 * lines it could not have, until the run guard stopped it without a word to the user. A
 * tailored draft keeps its own way out, the choice between the general resume and stopping.
 */
export function isPageFillAttempt(workspace: ResumeWorkspace, mode: string): boolean {
  if (mode === "increase_usage") return true;
  if (mode !== "write_item_lines") return false;
  if (factNeutralClosureActive(workspace)) return true;
  return allEvidenceWritten(workspace) && (
    Boolean(workspace.factNeutralAuthorization) ||
    workspace.selectionPolicy === "user_directed" ||
    resumeGenerationStrategy(workspace.sourceSnapshot) === "general"
  );
}

export function recordPageFillOutcome(
  workspace: ResumeWorkspace,
  grew: boolean,
): ResumeWorkspace {
  if (grew) return clearPageFillProgress(workspace);
  const consecutiveZeroGrowthRounds =
    (workspace.pageFillProgress?.consecutiveZeroGrowthRounds ?? 0) + 1;
  if (consecutiveZeroGrowthRounds < MAX_ZERO_GROWTH_ROUNDS) {
    return { ...workspace, pageFillProgress: { consecutiveZeroGrowthRounds } };
  }
  if (factNeutralClosureActive(workspace)) {
    return stopFactNeutralClosure({
      workspace: { ...workspace, pageFillProgress: {
        consecutiveZeroGrowthRounds,
      } },
      kind: "page_fill_stalled",
      reason: "事实中性篇幅收尾连续两轮没有真实页面增高",
    });
  }
  return {
    ...workspace,
    status: "needs_user_decision",
    pageFillProgress: { consecutiveZeroGrowthRounds },
    materialRequest: {
      kind: "page_fill_stalled",
      reason: "篇幅阶段连续两轮真实测量没有可安全落地的页面增高",
      question: initialMaterialQuestion("现有事实连续两轮都无法让简历安全增加篇幅。继续换说法只会产生空泛内容，因此需要补充一段最相关经历中的具体职责、项目背景、使用的方法或工具、协作范围、交付物或可验证结果。你可以直接描述，也可以上传旧简历、工作总结、项目文档、报告、模型或汇报 PPT；如果暂时想不到，请直接告诉我，我会用该岗位的具体工作场景帮你一起回忆。"),
      discoveryStage: "guidance",
      requestedAt: new Date().toISOString(),
    },
  };
}

export function clearPageFillProgress(workspace: ResumeWorkspace): ResumeWorkspace {
  if (!workspace.pageFillProgress) return workspace;
  const { pageFillProgress: _discarded, ...rest } = workspace;
  void _discarded;
  return rest;
}
