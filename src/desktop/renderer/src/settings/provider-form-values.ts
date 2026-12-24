import type { AiProviderPublicView, AiProviderSaveInput } from "@desktop/types";
import { isSameServer, tidyAddress, worksWithoutKey } from "../../../../agent/provider-address.js";
import { AI_PROVIDER_PRESETS, CUSTOM_PROVIDER, parseContextWindow, presetFor } from "./ai-provider-presets";
import { tidyKey } from "./provider-key";

export interface ProviderFields { baseUrl: string; modelId: string; apiKey: string; contextWindow: string }

/** What is wrong with the form before anything is sent, in the order the user meets the fields. */
export function missingField(fields: ProviderFields, keySaved: boolean, serviceKnown: boolean): string | undefined {
  if (!fields.apiKey.trim() && !fields.baseUrl.trim() && !serviceKnown) return "请粘贴 API Key。";
  if (!fields.baseUrl.trim()) return serviceKnown ? "请填写接口地址，它写在模型服务商的文档里" : "请先选这个 Key 是哪家的。";
  // A key without its server is what a saved address stands for; a new one needs its own.
  if (!fields.apiKey.trim() && !keySaved && !worksWithoutKey(tidyAddress(fields.baseUrl))) return "请粘贴 API Key。";
  return undefined;
}

/** The address someone typed without its path is completed when it is one of the known services. */
export function completeAddress(typed: string): string {
  const address = tidyAddress(typed);
  if (presetFor(address) !== CUSTOM_PROVIDER || !/^https?:\/\/[^/]+$/iu.test(address)) return address;
  return AI_PROVIDER_PRESETS.find((preset) => isSameServer(preset.baseUrl, address))?.baseUrl ?? address;
}

export function toSaveInput(fields: ProviderFields): AiProviderSaveInput {
  const tokens = parseContextWindow(fields.contextWindow);
  const apiKey = tidyKey(fields.apiKey);
  return {
    baseUrl: completeAddress(fields.baseUrl), modelId: fields.modelId.trim(),
    ...(apiKey ? { apiKey } : {}), ...(tokens === undefined ? {} : { contextWindow: tokens }),
  };
}

/** The saved service at this server, in use or not. */
export function savedAt(saved: AiProviderPublicView | undefined, baseUrl: string): AiProviderPublicView | undefined {
  const here = saved ? [saved, ...saved.others ?? []].filter((item) => isSameServer(item.baseUrl, baseUrl)) : [];
  return here.find((item) => item.hasApiKey) ?? here[0];
}
