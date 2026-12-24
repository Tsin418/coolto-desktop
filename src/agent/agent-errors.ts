import type { TurnGovernorStopReason } from "./turn-governor.js";

// The agent does not know whether a draft exists; the chat adds that where one does.
export const OUTPUT_REPETITION_ERROR =
  "检测到模型输出停滞或重复，本次生成未完成，请重试。";
export const OUTPUT_REPEATED_CYCLE_ERROR =
  "检测到模型输出停滞或重复（可见内容连续循环），本次生成未完成，请重试。";
export const OUTPUT_NARRATIVE_LIMIT_ERROR =
  "检测到模型输出停滞或重复（可见说明超过 8000 字），本次生成未完成，请重试。";
export const TURN_GOVERNOR_ERROR =
  "检测到助手连续重复做同一步且没有完成任务，本次生成未完成。";
export const MODEL_TRANSIENT_ERROR =
  "模型连接暂时中断，自动重试后仍未恢复。请检查网络，并在「设置 → AI 接口」核对接口地址，然后重试。";

/** The service reported an error in the middle of its answer; its own words may follow on a second line. */
export const MODEL_BROKE_OFF_ERROR = "模型服务在回答途中出错，这次没有写完。请稍后再试。";

const TURN_LIMIT_ERROR = "自动处理已达到轮次上限；本次任务未完成。";
const GOVERNOR_ERRORS: Record<TurnGovernorStopReason, string> = {
  same_tool_outcome: 
    "连续操作返回了相同结果，自动处理已停止；本次任务未完成。如果总是这样，请在「设置 → AI 接口」换一个模型。",
  same_tool_sequence: "连续操作没有产生新的正式内容或版面进展，自动处理已停止；本次任务未完成。",
  repeated_tool_errors: 
    "连续工具调用失败，自动处理已停止；本次任务未完成。如果总是这样，请在「设置 → AI 接口」换一个模型。",
  maximum_turns: TURN_LIMIT_ERROR,
  maximum_phase_turns: TURN_LIMIT_ERROR,
  maximum_total_turns: TURN_LIMIT_ERROR,
  terminal_model_failure: "模型执行被中断，自动处理无法继续；本次任务未完成。",
};

export function turnGovernorError(reason: TurnGovernorStopReason): string {
  return GOVERNOR_ERRORS[reason];
}

const INTERRUPTED_RUN_ERRORS = new Set([
  OUTPUT_REPETITION_ERROR, OUTPUT_REPEATED_CYCLE_ERROR, OUTPUT_NARRATIVE_LIMIT_ERROR,
  TURN_GOVERNOR_ERROR, MODEL_TRANSIENT_ERROR, MODEL_BROKE_OFF_ERROR, ...Object.values(GOVERNOR_ERRORS),
]);

/** A run that was cut off midway, so work it had already saved is worth mentioning. */
export function isInterruptedRunError(message: string): boolean {
  return INTERRUPTED_RUN_ERRORS.has(message.split("\n")[0]!);
}

export function isTransientModelError(message: string | undefined): boolean {
  return Boolean(
    message &&
    /terminated|connection (?:lost|error)|socket hang up|timed? out|timeout|ended without finish_reason/iu.test(message),
  );
}

/** What the user reads when a model call failed: never the network layer's own "terminated". */
export function modelCallError(message: string | undefined): string {
  return isTransientModelError(message) ? MODEL_TRANSIENT_ERROR : message ?? "模型调用失败";
}

export function outputRepetitionError(
  reason: "repeated_cycle" | "narrative_limit" | undefined,
): string {
  if (reason === "repeated_cycle") return OUTPUT_REPEATED_CYCLE_ERROR;
  if (reason === "narrative_limit") return OUTPUT_NARRATIVE_LIMIT_ERROR;
  return OUTPUT_REPETITION_ERROR;
}
