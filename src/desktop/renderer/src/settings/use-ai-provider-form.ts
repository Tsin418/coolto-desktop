import { computed, onMounted, ref, watch } from "vue";

import type { AiProviderDesktopApi, AiProviderPublicView } from "@desktop/types";
import { isLoopbackAddress, isSameServer, worksWithoutKey } from "../../../../agent/provider-address.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { connectingMessage, modelWanted } from "./ai-provider-messages";
import { COMFORTABLE_CONTEXT_WINDOW, CUSTOM_PROVIDER, parseContextWindow, presetById, presetFor, RECOMMENDED_PROVIDER, sendsKeyInTheOpen } from
  "./ai-provider-presets";
import { connectProvider, isConnected, type ConnectStep } from "./connect-provider";
import { orderedModels, suggestedModels } from "./model-choice";
import { completeAddress, missingField, savedAt, toSaveInput } from "./provider-form-values";
import { guessProviders, tidyKey } from "./provider-key";

/** Shorter text is still being typed. */
const KEY_LENGTH = 16;
export interface ConnectedModel { baseUrl: string; modelId: string; warning?: string; untested?: boolean; switched?: boolean }

/** What a page that connects a model holds. `blank`: nothing is chosen for the user until the key says what it is. */
export function useAiProviderForm(api: AiProviderDesktopApi, blank = false) {
  const baseUrl = ref("");
  const modelId = ref("");
  const apiKey = ref("");
  const contextWindow = ref("");
  const service = ref("");
  const saved = ref<AiProviderPublicView>();
  const step = ref<ConnectStep>();
  const error = ref<string>();
  const connected = ref<ConnectedModel>();
  const models = ref<string[]>([]);
  /** The service has to be told which model to use. */
  const askModel = ref(false);
  const listing = ref(false);
  /** Services the pasted key can be from, when its shape leaves more than one. */
  const candidates = ref<readonly string[]>([]);
  /** The service was read from the key, and the page says so. */
  const recognised = ref(false);
  const canSaveAnyway = ref(false);
  let triedModel = "";
  /** The service or the address is what the user entered, not a guess or what was there before. */
  let chosenByUser = false;
  let attempt = 0;

  const fields = computed(() => ({ baseUrl: baseUrl.value, modelId: modelId.value, apiKey: apiKey.value,
    contextWindow: contextWindow.value }));
  const local = computed(() => isLoopbackAddress(baseUrl.value));
  const keyless = computed(() => worksWithoutKey(baseUrl.value));
  const insecure = computed(() => sendsKeyInTheOpen(baseUrl.value));
  const keepsSavedKey = computed(() => Boolean(baseUrl.value && savedAt(saved.value, baseUrl.value)?.hasApiKey));
  const suggested = computed(() => suggestedModels(baseUrl.value, models.value));
  /** Saving would throw away a key that may still work. */
  const replacesKey = computed(() => keepsSavedKey.value && Boolean(apiKey.value.trim()));
  const address = computed({ get: () => baseUrl.value, set: (text) => { chosenByUser = true; baseUrl.value = text; } });
  const smallWindow = computed(() => (parseContextWindow(contextWindow.value) ?? Infinity) < COMFORTABLE_CONTEXT_WINDOW);

  onMounted(() => {
    void api.get().then((view) => {
      saved.value = view;
      if (!(blank && !isConnected(view)) && !apiKey.value && !service.value) fill(view, "");
    }).catch((caught: unknown) => { error.value = ipcErrorText(caught); });
  });
  // An answer belongs to the values it was made with.
  watch(fields, (next, previous) => {
    stop();
    connected.value = undefined;
    error.value = undefined;
    canSaveAnyway.value = false;
    if (next.baseUrl !== previous.baseUrl || next.apiKey !== previous.apiKey) models.value = [];
    if (next.baseUrl === previous.baseUrl) return;
    if (next.baseUrl) service.value = presetFor(next.baseUrl);
    // The model of a saved service means nothing to another one.
    const before = savedAt(saved.value, previous.baseUrl);
    if (before && next.modelId === before.modelId && !isSameServer(next.baseUrl, previous.baseUrl)) modelId.value = "";
  }, { flush: "sync" });
  watch(apiKey, recognise, { flush: "sync" });

  function fill(view: AiProviderPublicView, key: string): void {
    baseUrl.value = view.baseUrl;
    // Before the first connection it is only a default, and the service may have something better.
    modelId.value = isConnected(view) ? view.modelId : "";
    contextWindow.value = view.contextWindow ? String(view.contextWindow) : "";
    apiKey.value = key;
  }

  function recognise(key: string): void {
    recognised.value = false;
    candidates.value = [];
    if (tidyKey(key).length < KEY_LENGTH) return;
    const ids = guessProviders(key);
    // A relay, and a server of the user's own, take keys of any shape.
    const own = service.value === CUSTOM_PROVIDER || keyless.value;
    if (ids.length === 1) {
      if (own && chosenByUser) return;
      if (ids[0] !== service.value) { select(ids[0]!); chosenByUser = false; }
      recognised.value = true;
    } else if (ids.length && !(service.value && (chosenByUser || (keepsSavedKey.value && (own || ids.includes(service.value)))))) {
      // Not the service that happens to be shown: the key would go to a company it is not from.
      candidates.value = ids;
      select("");
    }
  }

  /** Fills in the address. Model and window belong to the previous service, and so does a saved key. */
  function select(id: string): void {
    const next = presetById(id);
    const known = next && savedAt(saved.value, next.baseUrl);
    const key = apiKey.value;
    service.value = id;
    if (known && isConnected(known)) return fill(known, key);
    baseUrl.value = next?.baseUrl ?? "";
    modelId.value = "";
    contextWindow.value = "";
    askModel.value = false;
  }

  /** The user says which service it is. A key typed for the service before does not go to the next one. */
  function choose(id: string): void {
    if (id === service.value) { chosenByUser = true; return; }
    const possible = guessProviders(apiKey.value);
    // A relay hands out keys that look like everyone's.
    const fits = !service.value || candidates.value.includes(id) || !possible.length || (id === CUSTOM_PROVIDER && possible.length > 1);
    const offered = candidates.value;
    if (!fits) apiKey.value = "";
    select(id);
    chosenByUser = true;
    candidates.value = offered.includes(id) ? offered : [];
    recognised.value = false;
  }

  /** Gives up what is running: its answer is dropped, and nothing is saved. */
  function stop(): void {
    attempt += 1;
    step.value = undefined;
  }

  async function run(action: (isCurrent: () => boolean) => Promise<void>): Promise<void> {
    if (step.value) return;
    error.value = missingField(fields.value, keepsSavedKey.value, Boolean(service.value));
    connected.value = undefined;
    canSaveAnyway.value = false;
    if (error.value) return;
    baseUrl.value = completeAddress(baseUrl.value);
    const current = attempt;
    try {
      await action(() => current === attempt);
    } catch (caught: unknown) {
      if (current === attempt) error.value = ipcErrorText(caught);
    } finally {
      if (current === attempt) step.value = undefined;
    }
  }

  function done(view: AiProviderPublicView, more: Partial<ConnectedModel> = {}): void {
    const listed = models.value;
    saved.value = view;
    fill(view, "");
    models.value = listed;
    askModel.value = false;
    chosenByUser = false;
    connected.value = { baseUrl: view.baseUrl, modelId: view.modelId, ...more };
  }

  /** Reads the models, picks one, tries it and saves. Resolves to what is in use when it worked. */
  async function connect(): Promise<ConnectedModel | undefined> {
    await run(async (isCurrent) => {
      step.value = { step: "models" };
      const outcome = await connectProvider(api, toSaveInput(fields.value), (next) => { if (isCurrent()) step.value = next; }, isCurrent);
      // Saved is saved: a change made meanwhile must not hide which service the chat uses now.
      if (!isCurrent() || outcome.status === "stopped") { if (outcome.status === "connected") saved.value = outcome.view; return; }
      if (outcome.status !== "connected") baseUrl.value = outcome.baseUrl;
      models.value = outcome.models;
      if (outcome.status === "connected") return done(outcome.view, outcome.warning ? { warning: outcome.warning } : {});
      askModel.value ||= outcome.status === "needs_model" || Boolean(outcome.models.length);
      if (outcome.status === "failed") {
        triedModel = outcome.modelId ?? modelId.value;
        canSaveAnyway.value = true;
      }
      error.value = outcome.status === "needs_model" ? modelWanted(outcome.models.length, outcome.message)
        : connectingMessage(outcome.message);
    });
    return connected.value;
  }

  /** For someone who is offline now, or whose service refuses the test. */
  async function saveAnyway(): Promise<ConnectedModel | undefined> {
    const model = modelId.value.trim() || triedModel;
    if (!model && !isSameServer(baseUrl.value, RECOMMENDED_PROVIDER.baseUrl)) {
      askModel.value = true;
      error.value = "请填写模型名，它写在模型服务商的文档里";
      return undefined;
    }
    await run(async () => {
      step.value = { step: "save" };
      done(await api.save({ ...toSaveInput(fields.value), modelId: model }), { untested: true });
    });
    return connected.value;
  }

  /** For the list of models before connecting; stays quiet, as connecting says what is wrong. */
  async function loadModels(): Promise<void> {
    if (models.value.length || listing.value || step.value || missingField(fields.value, keepsSavedKey.value, true)) return;
    const { baseUrl: server, apiKey: key } = toSaveInput(fields.value);
    const current = attempt;
    listing.value = true;
    const list = await api.models({ baseUrl: server, ...(key ? { apiKey: key } : {}) }).catch(() => undefined);
    listing.value = false;
    if (current === attempt && list?.status === "ok") models.value = orderedModels(list.baseUrl, list.models);
  }

  async function change(action: () => Promise<AiProviderPublicView>, switched: boolean): Promise<ConnectedModel | undefined> {
    if (step.value) return undefined;
    step.value = { step: "save" };
    try {
      const view = await action();
      candidates.value = [];
      done(view, { switched });
      if (!switched) connected.value = undefined;
    } catch (caught: unknown) {
      error.value = ipcErrorText(caught);
    } finally {
      step.value = undefined;
    }
    return connected.value;
  }
  const use = (server: string) => change(() => api.use(server), true);
  const forget = (server: string) => change(() => api.forget(server), false);

  return { apiKey, askModel, baseUrl: address, canSaveAnyway, candidates, choose, connect, connected, contextWindow, error, forget,
    insecure, keepsSavedKey, keyless, listing, loadModels, local, modelId, models, recognised, replacesKey, saveAnyway, saved, service,
    smallWindow, step, stop, suggested, use };
}

export type AiProviderForm = ReturnType<typeof useAiProviderForm>;
