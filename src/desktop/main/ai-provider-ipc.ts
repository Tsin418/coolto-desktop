import type { IpcMain } from "electron";

import { findLocalModelServers } from "../../agent/local-model-servers.js";
import { onModelUsage } from "../../agent/model-usage.js";
import { testProviderConnection } from "../../agent/provider-connection-test.js";
import { listProviderModels } from "../../agent/provider-model-list.js";
import type { AiProviderSaveInput, AiUsagePrice } from "../shared/types/ai-provider.js";
import { AiUsageStore } from "./ai-usage/usage-store.js";
import { ElectronAiProviderStore } from "./ai-provider-store.js";

export function registerAiProviderIpc(
  ipcMain: IpcMain,
  store = new ElectronAiProviderStore(),
  usage = new AiUsageStore(),
): void {
  // A count that cannot be written must not disturb the request it counts.
  onModelUsage((counted) => void usage.record(counted).catch(() => undefined));
  ipcMain.handle("ai-provider:usage", () => usage.view());
  ipcMain.handle("ai-provider:usage-price", (_event, input: unknown) => usage.setPrice(price(input)));
  // An unreadable config at startup leaves the env/default config; Settings reports it.
  void store.load().catch(() => undefined);
  ipcMain.handle("ai-provider:get", () => store.publicView());
  ipcMain.handle("ai-provider:save", (_event, input: AiProviderSaveInput) => store.save(formValues(input)));
  ipcMain.handle("ai-provider:test", async (_event, input: AiProviderSaveInput) =>
    testProviderConnection(await store.entered(formValues(input))));
  ipcMain.handle("ai-provider:models", async (_event, input: AiProviderSaveInput) =>
    listProviderModels(await store.entered(formValues({ ...input, modelId: "" }), false)));
  // No input: the window cannot choose what is looked at.
  ipcMain.handle("ai-provider:local", () => findLocalModelServers());
  ipcMain.handle("ai-provider:use", (_event, baseUrl: unknown) => store.use(address(baseUrl)));
  ipcMain.handle("ai-provider:forget", (_event, baseUrl: unknown) => store.forget(address(baseUrl)));
}

function address(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("AI 接口配置无效");
  return value;
}

function price(input: unknown): AiUsagePrice {
  const { server, model, inputPrice, outputPrice } = (input ?? {}) as Record<string, unknown>;
  const name = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 300;
  const amount = (value: unknown) => value === undefined ||
    (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000);
  if (!name(server) || !name(model) || !amount(inputPrice) || !amount(outputPrice)) throw new Error("单价无效，请填写 0 以上的数字");
  return {
    server: server as string, model: model as string,
    ...(inputPrice === undefined ? {} : { inputPrice: inputPrice as number }),
    ...(outputPrice === undefined ? {} : { outputPrice: outputPrice as number }),
  };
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
  "ai-provider:models",
  "ai-provider:local",
  "ai-provider:use",
  "ai-provider:forget",
  "ai-provider:usage",
  "ai-provider:usage-price",
] as const;
