<script setup lang="ts">
/** "补公司" beside a job that has none: one field, without opening the whole job. */
import { nextTick, ref, useTemplateRef } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { addCompany } from "../job-assets/add-company";
import { announceSaved } from "../lib/announce-saved";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ jdId: string; title: string }>();
const open = ref(false);
const company = ref("");
const busy = ref(false);
const error = ref<string>();
const input = useTemplateRef<HTMLInputElement>("input");
const trigger = useTemplateRef<HTMLButtonElement>("trigger");

async function show(): Promise<void> {
  company.value = "";
  error.value = undefined;
  open.value = true;
  await nextTick();
  input.value?.focus();
}
function close(): void {
  open.value = false;
  void nextTick(() => trigger.value?.focus());
}
useEscapeLayer(() => open.value, close, { dialog: true });

async function save(): Promise<void> {
  if (busy.value || !company.value.trim()) return;
  busy.value = true;
  error.value = undefined;
  try {
    await addCompany(desktopApi.jobAssets, props.jdId, company.value.trim());
    announceSaved();
    close();
  } catch (cause) {
    error.value = ipcErrorText(cause, "岗位操作失败");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <button ref="trigger" type="button" class="repository-link-action" data-testid="add-company"
    :aria-label="$tf('给“{title}”补公司', { title })" @click.stop="show">{{ $t('补公司') }}</button>
  <Teleport v-if="open" to="body">
    <div class="dialog-backdrop" @mousedown.self="close">
      <form class="dialog-card" role="dialog" aria-modal="true" :aria-label="$t('补公司')" @submit.prevent="save">
        <h2>{{ $t('补公司') }}</h2>
        <p>{{ title }}</p>
        <div class="tracker-form-stack">
          <label><span>{{ $t('公司') }}</span><input ref="input" v-model="company" maxlength="300" /></label>
        </div>
        <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
        <div class="dialog-actions">
          <button class="secondary-button" type="button" :disabled="busy" @click="close">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="busy || !company.trim()">{{ busy ? $t('正在保存…') : $t('保存') }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
