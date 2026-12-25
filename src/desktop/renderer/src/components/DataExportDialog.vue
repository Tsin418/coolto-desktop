<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { isImeComposing } from "../lib/ime-keyboard";
import { submitPrivacyExport } from "../privacy/privacy-export-form";
const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLElement>();
const form = ref<HTMLFormElement>();
const includeConversations = ref(true);
const includeDrafts = ref(true);
const includeFiles = ref(true);
const includeTasks = ref(false);
const busy = ref(false);
const error = ref<string>();
const result = ref<{ fileName: string | null; unreadable: number; cancelled: boolean }>();

onMounted(() => dialog.value?.querySelector<HTMLElement>("input")?.focus());
/** The file is written; an empty form underneath would look like nothing had happened. */
const done = computed(() => Boolean(result.value && !result.value.cancelled));
const finish = ref<HTMLButtonElement>();
// The form is disabled while exporting and loses the focus, and with it Escape and Tab.
watch(busy, (running) => {
  if (!running) void nextTick(() => done.value ? finish.value?.focus()
    : form.value?.querySelector<HTMLElement>('[type="password"]')?.focus());
});

async function submit(): Promise<void> {
  const values = new FormData(form.value);
  const exportValues = {
    passphrase: values.get("passphrase"),
    confirmation: values.get("confirmation"),
  };
  error.value = undefined;
  result.value = undefined;
  busy.value = true;
  try {
    const exported = await submitPrivacyExport({
      values: exportValues,
      options: {
        includeConversations: includeConversations.value,
        includeDrafts: includeDrafts.value,
        includeTasks: includeTasks.value,
        includeFiles: includeFiles.value,
      },
      reset: clearPassphrases,
      exportData: props.api.privacy.exportData,
    });
    result.value = {
      fileName: exported.fileName, unreadable: exported.unreadable ?? 0, cancelled: exported.status === "cancelled",
    };
  } catch (caught: unknown) {
    error.value = ipcErrorText(caught, "导出失败，请重试");
  } finally {
    busy.value = false;
  }
}

/** Resetting the whole form would empty the boxes too, while the values behind them stay ticked. */
function clearPassphrases(): void {
  for (const field of form.value?.querySelectorAll<HTMLInputElement>('[type="password"]') ?? []) {
    field.value = "";
  }
}

function keydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (!busy.value) emit("close");
    return;
  }
  if (event.key !== "Tab" || !dialog.value) return;
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex='-1'])",
  )];
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<template>
  <div class="dialog-backdrop privacy-data-backdrop" @mousedown.self="!busy && emit('close')">
    <section
      ref="dialog"
      class="dialog-card privacy-data-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-export-title"
      aria-describedby="privacy-export-description"
      @keydown="keydown"
    >
      <header class="privacy-data-dialog-header">
        <div>
          <h2 id="privacy-export-title">{{ $t('导出本机数据') }}</h2>
          <p id="privacy-export-description">{{ $t('导出为一个加密文件，可以在另一台电脑上恢复。总是包含个人资料、偏好、经历及历史版本、岗位、简历、投递及面试、笔记、提醒、投递常用答案、关注的公司、找岗位的设置和提醒开关。') }}</p>
        </div>
        <button class="icon-button" type="button" :disabled="busy" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
          <X :size="17" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>

      <form v-if="!done" ref="form" @submit.prevent="submit">
        <fieldset class="privacy-data-options">
          <legend>{{ $t('还要包含') }}</legend>
          <label><input v-model="includeConversations" type="checkbox" /> {{ $t('对话和匹配报告') }}</label>
          <label><input v-model="includeDrafts" type="checkbox" /> {{ $t('简历草稿与检查点') }}</label>
          <label><input v-model="includeFiles" type="checkbox" /> {{ $t('上传的材料和原始简历文件') }}</label>
          <label><input v-model="includeTasks" type="checkbox" /> {{ $t('后台任务摘要（只供查看，不会恢复）') }}</label>
        </fieldset>

        <p class="privacy-data-note">{{ $t('不包含 AI 接口的 API Key、邮箱连接、浏览器登录状态和日历关联，换电脑后需要重新设置。') }}</p>
        <label class="privacy-data-field">
          <span>{{ $t('导出密码') }}</span>
          <input name="passphrase" type="password" autocomplete="new-password" :disabled="busy" />
        </label>
        <label class="privacy-data-field">
          <span>{{ $t('再次输入导出密码') }}</span>
          <input name="confirmation" type="password" autocomplete="new-password" :disabled="busy" />
        </label>
        <p class="privacy-data-note">{{ $t('打开文件需要这个密码。Coolto 不保存它，忘记后无法找回。') }}</p>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
        <div class="privacy-data-actions">
          <button class="secondary-button" type="button" :disabled="busy" @click="emit('close')">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="busy">
            {{ busy ? $t('正在导出…') : $t('导出数据') }}
          </button>
        </div>
      </form>
      <p v-if="result" :class="result.cancelled ? 'privacy-data-status' : 'privacy-data-success'" role="status">
        {{ result.cancelled ? $t('已取消导出') : result.fileName ? `${$t('已导出到')} ${result.fileName}` : $t('导出已完成') }}
      </p>
      <p v-if="result?.unreadable" class="form-error" role="alert">
        {{ $tf('有 {count} 项内容无法读取，没有写进文件。', { count: result.unreadable }) }}
      </p>
      <div v-if="done" class="privacy-data-actions">
        <button ref="finish" class="primary-button" type="button" @click="emit('close')">{{ $t('完成') }}</button>
      </div>
    </section>
  </div>
</template>
