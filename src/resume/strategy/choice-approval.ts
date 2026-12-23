import type { ApprovalManager } from "../../approvals/approval-manager.js";
import type { ActionExecutor } from "../../approvals/executor-registry.js";
import type { ResumeStrategyFallbackDecision } from "./tailored-fallback.js";
import { usableBelowStandard } from "../workspace/below-standard-delivery.js";
import type { ResumeWorkspace } from "../workspace/types.js";

export const RESUME_STRATEGY_CHOICE_ACTION = "resume.strategy.choose";

export function requestResumeStrategyChoice(
  approvals: ApprovalManager,
  workspace: ResumeWorkspace,
  decision: ResumeStrategyFallbackDecision,
) {
  const usable = usableBelowStandard(workspace);
  return approvals.request({
    actionType: RESUME_STRATEGY_CHOICE_ACTION,
    scopeKey: `resume-strategy:${workspace.candidateId}`,
    risk: "write",
    title: usable ? "这份针对性简历仍未达标" : "这份岗位暂时无法生成可信的针对性简历",
    description: usable
      ? "草稿已保留，在预览上方确认原因后可以保存或导出。你也可以直接使用通用简历继续投递，或者不继续投递这个岗位。"
      : "AI 试了多次仍未达标，继续改写容易产生弱相关或空泛内容。你可以直接使用通用简历继续投递，或者不继续投递这个岗位。",
    preview: {
      summary: [{ label: "当前结果", value: usable ? "草稿已保留，仍未达标" : decision.reason }],
    },
  }, {
    candidateId: workspace.candidateId,
    candidateRevision: workspace.revision,
    options: decision.options,
  });
}

export function createResumeStrategyChoiceExecutor(): ActionExecutor {
  return {
    execute: async () => ({
      summary: "已选择使用通用简历",
      details: { choice: "use_general_resume" },
    }),
    reject: async () => undefined,
  };
}
