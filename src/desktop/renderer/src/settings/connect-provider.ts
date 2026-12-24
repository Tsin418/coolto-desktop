import type { AiProviderDesktopApi, AiProviderPublicView, AiProviderSaveInput, AiProviderTestResult } from "../../../shared/types.js";
import { isLoopbackAddress, isPrivateAddress } from "../../../../agent/provider-address.js";
import { DEFAULT_LLM_BASE_URL } from "../../../../local-desktop.js";
import { orderedModels, suggestedModels } from "./model-choice.js";

export type ConnectStep = { step: "models" } | { step: "test"; modelId: string } | { step: "save" };

export type ConnectOutcome = { models: string[]; baseUrl: string } & (
  | { status: "connected"; view: AiProviderPublicView; warning?: string }
  /** `modelId`: what was tried, so that saving anyway saves the same. */
  | { status: "failed"; message: string; modelId?: string }
  /** The service works, but the user has to say which model. `message` is why there is no list. */
  | { status: "needs_model"; message?: string }
  /** The user stopped it or changed the values. Nothing was saved. */
  | { status: "stopped" }
);

/** Whether a chat can start: there is a key, or a server of the user's own that needs none. */
export function isConnected(view: Pick<AiProviderPublicView, "baseUrl" | "hasApiKey">): boolean {
  return view.hasApiKey || isLoopbackAddress(view.baseUrl) || isPrivateAddress(view.baseUrl);
}

/**
 * Everything between pasting a key and the first message: which models there are, one that
 * answers and calls tools, and only then saving. Nothing is saved when it does not work.
 */
export async function connectProvider(
  api: AiProviderDesktopApi,
  input: AiProviderSaveInput,
  onStep: (step: ConnectStep) => void = () => undefined,
  wanted: () => boolean = () => true,
): Promise<ConnectOutcome> {
  onStep({ step: "models" });
  const { modelId: chosen, ...entered } = input;
  const list = await api.models({ baseUrl: entered.baseUrl, ...(entered.apiKey ? { apiKey: entered.apiKey } : {}) });
  if (list.status === "refused") return { status: "failed", message: list.message, models: [], baseUrl: entered.baseUrl };
  const baseUrl = list.status === "ok" ? list.baseUrl : entered.baseUrl;
  const listed = list.status === "ok" ? orderedModels(baseUrl, list.models) : [];
  const found = { models: listed, baseUrl };
  if (!wanted()) return { status: "stopped", ...found };
  const candidates = chosen.trim() ? [chosen.trim()] : toTry(baseUrl, listed, list.status === "ok");
  if (!candidates.length) {
    return { status: "needs_model", ...(list.status === "ok" ? {} : { message: list.message }), ...found };
  }

  let limited: { modelId: string; message: string } | undefined;
  let failed: { modelId: string; answer: AiProviderTestResult } | undefined;
  for (const modelId of candidates) {
    onStep({ step: "test", modelId });
    const answer = await api.test({ ...entered, baseUrl, modelId });
    if (!wanted()) return { status: "stopped", ...found };
    if (answer.status === "ok") {
      onStep({ step: "save" });
      return { status: "connected", view: await api.save({ ...entered, baseUrl, modelId }), ...found };
    }
    if (answer.status === "limited") limited ??= { modelId, message: answer.message };
    else failed ??= { modelId, answer };
    // Another model does not help against a wrong key or an empty account.
    if (answer.status === "failed" && !answer.otherModelMayWork) break;
  }
  if (limited) {
    onStep({ step: "save" });
    const view = await api.save({ ...entered, baseUrl, modelId: limited.modelId });
    return { status: "connected", view, warning: limited.message, ...found };
  }
  return { status: "failed", message: failed!.answer.message, modelId: failed!.modelId, ...found };
}

function toTry(baseUrl: string, listed: readonly string[], known: boolean): string[] {
  const suggested = suggestedModels(baseUrl, listed);
  if (suggested.length) return suggested;
  // What is on the user's own server was put there to be used.
  if (listed.length && (listed.length <= 3 || isLoopbackAddress(baseUrl) || isPrivateAddress(baseUrl))) return listed.slice(0, 3);
  // The host knows a model for the default address, also without a list.
  return !known && baseUrl.replace(/\/+$/u, "") === DEFAULT_LLM_BASE_URL ? [""] : [];
}
