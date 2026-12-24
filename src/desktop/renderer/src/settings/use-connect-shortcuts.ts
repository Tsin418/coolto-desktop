import type { AiProviderDesktopApi } from "@desktop/types";
import { watch } from "vue";
import { isSameServer, tidyAddress } from "../../../../agent/provider-address.js";
import { connectingMessage } from "./ai-provider-messages";
import { CUSTOM_PROVIDER, presetFor } from "./ai-provider-presets";
import { orderedModels, suggestedModels } from "./model-choice";
import { parsePastedConfig } from "./pasted-config";
import { completeAddress, missingField, toSaveInput } from "./provider-form-values";
import type { AiProviderForm, ConnectedModel } from "./use-ai-provider-form";

export const NO_MODEL_LIST = "这个服务没有给出模型列表。直接填模型名（写在服务商的文档里），再点“测试并保存”。";

/** The short ways into the form: a pasted block of settings, a server on this computer, a list read by itself. */
export function useConnectShortcuts(api: AiProviderDesktopApi, form: AiProviderForm) {
  const { apiKey, askModel, baseUrl, contextWindow, error, models, modelId, step } = form;
  /** The address the key in the box was entered for; "" while it has none. */
  let keyFor = "";
  watch(apiKey, () => { keyFor = baseUrl.value; }, { flush: "sync" });

  /** Returns true when the text was a block of settings and has been taken apart. */
  function paste(event: ClipboardEvent): boolean {
    const found = parsePastedConfig(event.clipboardData?.getData("text") ?? "");
    if (!found || step.value) return false;
    event.preventDefault();
    if (found.baseUrl) {
      // A key typed for another address does not follow to the pasted one.
      apiKey.value = "";
      baseUrl.value = completeAddress(tidyAddress(found.baseUrl));
    }
    if (found.apiKey) apiKey.value = found.apiKey;
    if (found.modelId) {
      modelId.value = found.modelId;
      askModel.value = true;
    } else void readList();
    return true;
  }

  /** Reads the models once an own address and its key are there, so a missing list shows before connecting. */
  async function readList(): Promise<void> {
    if (step.value || presetFor(baseUrl.value) !== CUSTOM_PROVIDER) return;
    if (!/^(?:https?:\/\/)?(?:[\w-]+\.[\w.-]+|localhost)(?::\d+)?(?:\/|$)/iu.test(baseUrl.value.trim())) return;
    const fields = { baseUrl: baseUrl.value, modelId: "", apiKey: apiKey.value, contextWindow: "" };
    if (missingField(fields, form.keepsSavedKey.value, true)) return;
    // Changed to another server, the address gets the old key only when the user says to connect.
    if (apiKey.value && keyFor && !isSameServer(completeAddress(keyFor), completeAddress(baseUrl.value))) return;
    const { baseUrl: server, apiKey: key } = toSaveInput(fields);
    const list = await api.models({ baseUrl: server, ...(key ? { apiKey: key } : {}) }).catch(() => undefined);
    // An answer about values that are gone, or one that came after connecting started, is dropped.
    if (!list || step.value || baseUrl.value !== fields.baseUrl || apiKey.value !== fields.apiKey) return;
    if (list.status === "refused") {
      error.value = connectingMessage(list.message);
      return;
    }
    askModel.value = true;
    if (list.status === "ok") {
      models.value = orderedModels(list.baseUrl, list.models);
      if (!modelId.value) modelId.value = suggestedModels(list.baseUrl, list.models)[0] ?? "";
    } else if (!modelId.value) error.value = NO_MODEL_LIST;
  }

  /** One click on a model that runs on this computer: no address and no key to type. */
  function useLocal(server: string, model: string): Promise<ConnectedModel | undefined> {
    apiKey.value = "";
    baseUrl.value = server;
    contextWindow.value = "";
    modelId.value = model;
    return form.connect();
  }

  return { paste, readList, useLocal };
}
