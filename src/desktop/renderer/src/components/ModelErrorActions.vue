<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { AiProviderPublicView } from "@desktop/types";

import { modelErrorReason, type ModelErrorReason } from "../chat/model-error-kind";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";
import { pointsAtAiSettings } from "../settings/ai-provider-messages";
import { presetById, presetFor, providerName } from "../settings/ai-provider-presets";
import { connectModel } from "../settings/open-settings";

/** The ways on from a trouble with the model service, next to what the chat says about it. */
const props = defineProps<{
  message: string | null | undefined;
  /** Asking again is possible here. */
  canGoOn?: boolean | undefined;
  /** Said somewhere else than in a chat, so there is no new chat to offer. */
  noChat?: boolean | undefined;
}>();
const emit = defineEmits<{ goOn: []; newChat: [] }>();

const reason = computed(() => modelErrorReason(props.message));
const saved = ref<AiProviderPublicView>();
const failed = ref<string>();
const switching = ref(false);
watch(reason, (next) => {
  if (next) void desktopApi.aiProvider.get().then((view) => { saved.value = view; }).catch(() => undefined);
}, { immediate: true });

/** The service's site, where the balance and the limits of the account are. */
const ACCOUNT: readonly ModelErrorReason[] = ["quota", "rateLimited", "forbidden"];
const site = computed(() => reason.value && ACCOUNT.includes(reason.value)
  ? presetById(presetFor(saved.value?.baseUrl ?? ""))?.keyPage : undefined);
/** Troubles another model may not have, whose sentence does not lead to the settings by itself. */
const otherModel = computed(() => Boolean(reason.value && !pointsAtAiSettings(props.message)));
/** The one used last comes first; the rest wait behind "other services". */
const others = computed(() => reason.value && props.canGoOn ? saved.value?.others ?? [] : []);
const all = ref(false);
const shown = computed(() => all.value ? others.value : others.value.slice(0, 1));

function openSite(): void {
  if (site.value) void desktopApi.shell.openExternal(site.value);
}

const choices = ref<HTMLButtonElement[]>([]);
/** The pressed button goes away; the keyboard moves on to the first of the services it brought up. */
async function showAll(): Promise<void> {
  all.value = true;
  await nextTick();
  choices.value?.[1]?.focus();
}

async function switchTo(baseUrl: string): Promise<void> {
  if (switching.value) return;
  switching.value = true;
  failed.value = undefined;
  try {
    await desktopApi.aiProvider.use(baseUrl);
    emit("goOn");
  } catch (error: unknown) {
    failed.value = ipcErrorText(error);
  } finally {
    switching.value = false;
  }
}
</script>

<template>
  <button v-if="otherModel" class="secondary-button" type="button" @click="connectModel(() => { if (canGoOn) emit('goOn'); })">
    {{ $t('换模型') }}
  </button>
  <button v-if="site" class="secondary-button" type="button" @click="openSite">{{ $t('去服务商网站查看') }}</button>
  <button v-if="reason === 'contextTooLong' && !noChat" class="secondary-button" type="button" @click="emit('newChat')">{{ $t('带上这句话开新对话') }}</button>
  <button v-for="item in shown" :key="item.baseUrl" ref="choices" class="secondary-button" type="button" :disabled="switching" @click="switchTo(item.baseUrl)">
    {{ $tf('换 {name} 继续', { name: $t(providerName(item.baseUrl)) }) }}
  </button>
  <button v-if="others.length > 1 && !all" class="secondary-button" type="button" aria-expanded="false" @click="showAll">{{ $t('其他服务') }}</button>
  <span v-if="failed" class="form-error" role="alert">{{ failed }}</span>
</template>
