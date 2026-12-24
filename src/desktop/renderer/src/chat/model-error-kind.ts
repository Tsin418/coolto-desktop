import { PROVIDER_ERRORS } from "../../../../agent/provider-error-texts.js";
import { MODEL_TRANSIENT_ERROR } from "../../../../agent/agent-errors.js";

export type ModelErrorReason = keyof typeof PROVIDER_ERRORS | "dropped";

/** Sentences a failed task ends with when its own reason was not one of the fixed ones. */
const OTHER: ReadonlyArray<readonly [start: string, reason: ModelErrorReason]> = [
  [MODEL_TRANSIENT_ERROR, "dropped"],
  ["任务因网络或服务暂时不可用而中断，可以稍后继续。", "dropped"],
  // What a refusal for lack of money is rewritten to, for a task or for a single request.
  ["模型服务账户余额不足", "quota"],
  ["模型这次没有返回回答。可以重试，或在「设置 → AI 接口」里换一个模型。", "serverError"],
];

/** Which trouble with the model service a shown message is about. Undefined: it is about something else. */
export function modelErrorReason(message: string | null | undefined): ModelErrorReason | undefined {
  const first = message?.split("\n")[0] ?? "";
  if (!first) return undefined;
  const fixed = (Object.keys(PROVIDER_ERRORS) as Array<keyof typeof PROVIDER_ERRORS>)
    .find((reason) => PROVIDER_ERRORS[reason] === first);
  return fixed ?? OTHER.find(([start]) => first.startsWith(start))?.[1];
}
