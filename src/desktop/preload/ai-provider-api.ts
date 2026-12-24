import { ipcRenderer } from "electron";

import type {
  AiProviderDesktopApi,
  AiProviderSaveInput,
} from "../shared/types/ai-provider.js";

export const aiProviderPreloadApi: AiProviderDesktopApi = {
  get: () => ipcRenderer.invoke("ai-provider:get"),
  save: (input: AiProviderSaveInput) => ipcRenderer.invoke("ai-provider:save", input),
  test: (input: AiProviderSaveInput) => ipcRenderer.invoke("ai-provider:test", input),
  models: (input) => ipcRenderer.invoke("ai-provider:models", input),
  localServers: () => ipcRenderer.invoke("ai-provider:local"),
  use: (baseUrl: string) => ipcRenderer.invoke("ai-provider:use", baseUrl),
  forget: (baseUrl: string) => ipcRenderer.invoke("ai-provider:forget", baseUrl),
  usage: () => ipcRenderer.invoke("ai-provider:usage"),
  setUsagePrice: (price) => ipcRenderer.invoke("ai-provider:usage-price", price),
};
