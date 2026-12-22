import type { IpcMain } from "electron";

import { testProviderConnection } from "../../agent/provider-connection-test.js";
import type { AiProviderSaveInput } from "../shared/types/ai-provider.js";
import { ElectronAiProviderStore } from "./ai-provider-store.js";

export function registerAiProviderIpc(
  ipcMain: IpcMain,
  store = new ElectronAiProviderStore(),
): void {
  // An unreadable config at startup leaves the env/default config; Settings reports it.
  void store.load().catch(() => undefined);
  ipcMain.handle("ai-provider:get", () => store.publicView());
  ipcMain.handle("ai-provider:save", (_event, input: AiProviderSaveInput) => store.save(formValues(input)));
  ipcMain.handle("ai-provider:test", async (_event, input: AiProviderSaveInput) =>
    testProviderConnection(await store.entered(formValues(input))));
}

function formValues(input: AiProviderSaveInput): AiProviderSaveInput {
  if (!input || typeof input.baseUrl !== "string" || typeof input.modelId !== "string") {
    throw new Error("AI 接口配置无效");
  }
  return {
    baseUrl: input.baseUrl,
    modelId: input.modelId,
    ...(typeof input.apiKey === "string" ? { apiKey: input.apiKey } : {}),
    ...(typeof input.contextWindow === "number" ? { contextWindow: input.contextWindow } : {}),
  };
}

export const AI_PROVIDER_IPC_CHANNELS = [
  "ai-provider:get",
  "ai-provider:save",
  "ai-provider:test",
] as const;
