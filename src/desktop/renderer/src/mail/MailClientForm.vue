<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";

import type { DesktopApi, MailProviderView } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { isImeComposing } from "../lib/ime-keyboard";
import { MAIL_CLIENT_GUIDES } from "./mail-client-guides";

const props = defineProps<{ api: DesktopApi; provider: MailProviderView }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const guide = computed(() => MAIL_CLIENT_GUIDES[props.provider.provider]);
const saved = computed(() => props.provider.source === "saved");
const clientId = ref(saved.value ? props.provider.clientId ?? "" : "");
const clientSecret = ref("");
const busy = ref(false);
const error = ref<string>();
const field = useTemplateRef<HTMLInputElement>("field");
const errorId = useId();
const keepsSecret = computed(() => saved.value && props.provider.hasClientSecret
  && clientId.value.trim() === props.provider.clientId);

onMounted(() => field.value?.focus());

async function run(work: () => Promise<void>): Promise<void> {
  busy.value = true;
  error.value = undefined;
  try {
    await work();
    emit("saved");
  } catch (cause) {
    error.value = ipcErrorText(cause);
  } finally { busy.value = false; }
}
const save = (): Promise<void> => run(() => props.api.mailConnections.saveClient(props.provider.provider, {
  clientId: clientId.value.trim(),
  ...(clientSecret.value.trim() ? { clientSecret: clientSecret.value.trim() } : {}),
}));
const remove = (): Promise<void> => run(() => props.api.mailConnections.removeClient(props.provider.provider));
async function open(url: string): Promise<void> {
  try { await props.api.shell.openExternal(url); }
  catch (cause) { error.value = ipcErrorText(cause); }
}
</script>

<template>
  <form class="ai-provider-form mail-client-form" @submit.prevent="save" @keydown.esc.stop.prevent="!isImeComposing($event) && emit('close')">
    <ol class="mail-client-steps">
      <li v-for="step in guide.steps" :key="step.text">
        {{ $t(step.text) }}
        <button v-if="step.link" class="mail-link" type="button" @click="open(step.link.url)">
          {{ $t(step.link.label) }}<ExternalLink :size="12" aria-hidden="true" />
        </button>
      </li>
    </ol>
    <label>
      <span>{{ $t('客户端 ID') }}</span>
      <input ref="field" v-model="clientId" type="text" :name="`mail-client-${provider.provider}`" autocomplete="off"
        spellcheck="false" required :placeholder="guide.idExample" :aria-describedby="error ? errorId : undefined">
    </label>
    <label v-if="provider.provider === 'gmail'">
      <span>{{ $t('客户端密钥') }}</span>
      <input v-model="clientSecret" type="password" name="mail-client-secret" autocomplete="off" :required="!keepsSecret"
        :placeholder="$t(keepsSecret ? '已保存，留空则保持不变' : '保存后不再显示')">
    </label>
    <p v-if="error" :id="errorId" class="form-error" role="alert">{{ error }}</p>
    <div class="ai-provider-actions">
      <button class="secondary-button" type="submit" :disabled="busy">{{ $t(busy ? '正在保存…' : '保存') }}</button>
      <button class="secondary-button" type="button" :disabled="busy" @click="emit('close')">{{ $t('取消') }}</button>
      <button v-if="saved" class="secondary-button" type="button" :disabled="busy" @click="remove">
        {{ $t('移除客户端') }}
      </button>
    </div>
    <p v-for="limit in guide.limits" :key="limit" class="ai-provider-note">{{ $t(limit) }}</p>
  </form>
</template>

<style scoped>
.mail-client-form { gap: 10px; padding: 4px 0 6px; }
.mail-client-steps { display: grid; gap: 6px; margin: 0; padding-left: 18px; color: var(--text-soft); font-size: 12.5px; line-height: 1.6; }
.mail-client-form .mail-link { display: inline-flex; align-items: center; gap: 3px; padding: 0; background: transparent;
  color: var(--text); font: inherit; text-decoration: underline; text-underline-offset: 2px; }
</style>
