import type { ResumeCompileResult } from "../compiler-types.js";
import { maxReachableUsageRatio } from "./workspace-status.js";

export type CompileObservationState = "current" | "missing" | "stale";
export type ResumeTerminalKind =
  | "ready_for_approval"
  | "needs_user_decision"
  | "stopped"
  | "failed";

export interface TerminalContinuation {
  visible: true;
  continueAutomatically: false;
  text: string;
}

export function compileObservationState(
  revision: number,
  observedRevision: number | undefined,
): CompileObservationState {
  if (observedRevision === undefined) return "missing";
  return observedRevision === revision ? "current" : "stale";
}

export function hasCurrentCompileObservation(input: {
  revision: number;
  observedRevision: number | undefined;
}): boolean {
  return compileObservationState(input.revision, input.observedRevision) === "current";
}

export function maxReachableUsageRatioForRuntime(
  result: ResumeCompileResult,
  maxBulletLines: 2 | 3 = 3,
): number {
  return maxReachableUsageRatio(result, maxBulletLines);
}

/** `belowStandard`: the draft falls short but the user may still use it after confirming why. */
export function terminalContinuationFor(
  kind: ResumeTerminalKind,
  belowStandard = false,
): TerminalContinuation {
  const text = {
    ready_for_approval: "简历已达标，可以预览、保存和导出。",
    needs_user_decision: belowStandard
      ? "简历还没达标。可以继续补充，也可以在预览上方确认原因后直接保存或导出。"
      : "简历还没达标。请回答对话里的问题，或告诉助手没有更多材料。",
    stopped: belowStandard
      ? "已停止追问，草稿已保留。它没有达标，但可以在预览上方确认原因后保存或导出。"
      : "已停止追问，草稿已保留。",
    failed: "本次简历处理未完成，已保留最近一次有效草稿。",
  }[kind];
  return { visible: true, continueAutomatically: false, text };
}
