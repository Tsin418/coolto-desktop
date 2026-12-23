import { computed, onMounted, ref, watch } from "vue";

import type { AiProviderDesktopApi, AiProviderPublicView, AiProviderSaveInput, AiProviderTestResult } from
  "@desktop/types";
import { isLoopbackAddress, isSameServer } from "../../../../agent/provider-address.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate } from "../i18n/locale";
import { AI_PROVIDER_PRESETS, COMFORTABLE_CONTEXT_WINDOW, CUSTOM_PROVIDER, parseContextWindow, presetFor, sendsKeyInTheOpen } from
  "./ai-provider-presets";

/** What the AI settings form holds, and what it can do with it: save, or try it without saving. */
export function useAiProviderForm(api: AiProviderDesktopApi) {
  const baseUrl = ref("");
  const modelId = ref("");
  const apiKey = ref("");
  const contextWindow = ref("");
  const saved = ref<AiProviderPublicView>();
  const busy = ref<"save" | "test">();
  const error = ref<string>();
  const justSaved = ref(false);
  const result = ref<AiProviderTestResult>();
  let attempt = 0;

  const preset = computed(() => presetFor(baseUrl.value));
  const local = computed(() => isLoopbackAddress(baseUrl.value));
  const insecure = computed(() => sendsKeyInTheOpen(baseUrl.value));
  const keepsSavedKey = computed(() =>
    Boolean(saved.value?.hasApiKey && isSameServer(baseUrl.value, saved.value.baseUrl)));
  const smallWindow = computed(() => {
    const tokens = parseContextWindow(contextWindow.value);
    return tokens !== undefined && tokens < COMFORTABLE_CONTEXT_WINDOW;
  });

  onMounted(() => {
    void api.get().then(show).catch((caught: unknown) => { error.value = ipcErrorText(caught); });
  });
  // A result belongs to the values it was made with.
  watch([baseUrl, modelId, apiKey, contextWindow], () => {
    attempt += 1;
    result.value = undefined;
    justSaved.value = false;
    error.value = undefined;
  }, { flush: "sync" });

  function show(view: AiProviderPublicView): void {
    saved.value = view;
    baseUrl.value = view.baseUrl;
    modelId.value = view.modelId;
    contextWindow.value = view.contextWindow ? String(view.contextWindow) : "";
    apiKey.value = "";
  }

  /** Fills in the address. Model, key and window belong to the previous service. */
  function choose(id: string): void {
    const next = id === CUSTOM_PROVIDER ? { id, baseUrl: "" }
      : AI_PROVIDER_PRESETS.find((candidate) => candidate.id === id);
    if (!next || next.id === preset.value) return;
    if (saved.value && presetFor(saved.value.baseUrl) === next.id) return show(saved.value);
    baseUrl.value = next.baseUrl;
    modelId.value = "";
    apiKey.value = "";
    contextWindow.value = "";
  }

  function values(): AiProviderSaveInput {
    const tokens = parseContextWindow(contextWindow.value);
    return {
      baseUrl: baseUrl.value,
      modelId: modelId.value,
      ...(apiKey.value.trim() ? { apiKey: apiKey.value } : {}),
      ...(tokens === undefined ? {} : { contextWindow: tokens }),
    };
  }

  async function run(kind: "save" | "test", action: () => Promise<void>): Promise<void> {
    if (busy.value) return;
    error.value = undefined;
    result.value = undefined;
    justSaved.value = false;
    // The host reads "no address" as the default service, which this key may not be for.
    if (!baseUrl.value.trim()) {
      error.value = translate("请填写接口地址，它写在模型服务商的文档里");
      return;
    }
    busy.value = kind;
    try {
      await action();
    } catch (caught: unknown) {
      error.value = ipcErrorText(caught);
    } finally {
      busy.value = undefined;
    }
  }

  const save = () => run("save", async () => {
    show(await api.save(values()));
    justSaved.value = true;
  });

  const test = () => run("test", async () => {
    const current = attempt;
    const answer = await api.test(values());
    if (current === attempt) result.value = answer;
  });

  return { apiKey, baseUrl, busy, choose, contextWindow, error, insecure, justSaved, keepsSavedKey, local,
    modelId, preset, result, save, smallWindow, test };
}
