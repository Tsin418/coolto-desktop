<script setup lang="ts">
import { FileUp, X } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { reloadPage } from "../app/reload-page";
import { isImeComposing } from "../lib/ime-keyboard";
import { appLocale } from "../i18n/locale";
import { restoreRows } from "../privacy/data-restore-view";
import { useDataRestore } from "../privacy/use-data-restore";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLElement>();
const passphrase = ref<HTMLInputElement>();
const { apply, busy, changed, choose, error, file, nothingNew, open, preview, result } = useDataRestore(props.api.data.restore);
const rows = computed(() => restoreRows(result.value ?? preview.value?.counts ?? [], result.value !== undefined));
const exportedAt = computed(() => preview.value
  ? new Date(preview.value.exportedAt).toLocaleString(appLocale.value, { dateStyle: "medium", timeStyle: "short" }) : "");

onMounted(() => dialog.value?.querySelector<HTMLElement>("[data-restore-initial-focus]")?.focus());
// Fields are disabled while a step runs and lose the focus; the next thing to do gets it after.
watch(busy, (step) => {
  if (!step) void nextTick(() => {
    (passphrase.value ?? dialog.value?.querySelector<HTMLElement>(".primary-button:enabled")
      ?? dialog.value?.querySelector<HTMLElement>("[data-restore-initial-focus]"))?.focus();
  });
});

async function submit(): Promise<void> {
  const field = passphrase.value;
  if (!field) return;
  const value = field.value;
  field.value = "";
  await open(value);
}

function close(): void {
  if (busy.value === "apply") return;
  if (changed.value) reloadPage();
  else emit("close");
}

function keydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || isImeComposing(event)) return;
  event.preventDefault();
  event.stopPropagation();
  close();
}
</script>

<template>
  <div class="dialog-backdrop privacy-data-backdrop" @mousedown.self="close">
    <section
      ref="dialog"
      class="dialog-card privacy-data-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-restore-title"
      aria-describedby="data-restore-description"
      @keydown="keydown"
    >
      <header class="privacy-data-dialog-header">
        <div>
          <h2 id="data-restore-title">{{ $t(result ? '恢复完成' : '从导出文件恢复') }}</h2>
          <p id="data-restore-description">
            {{ $t(result ? '数据已保存到这台电脑。点击“完成”后 Coolto 会重新载入。'
              : '把另一台电脑或以前导出的数据加到这里。已有的内容不会被覆盖或删除。') }}
          </p>
        </div>
        <button class="icon-button" type="button" :disabled="busy === 'apply'" :aria-label="$t('关闭')" :title="$t('关闭')" @click="close">
          <X :size="17" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>

      <div v-if="!result" class="data-restore-file">
        <button class="secondary-button" type="button" data-restore-initial-focus :disabled="Boolean(busy)" @click="choose">
          <FileUp :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t(file ? '换一个文件' : '选择导出文件') }}</span>
        </button>
        <span v-if="file" class="data-restore-name">{{ file.fileName }}</span>
      </div>

      <form v-if="file && !preview && !file.noPassphrase" class="data-restore-form" @submit.prevent="submit">
        <label class="privacy-data-field">
          <span>{{ $t('导出密码') }}</span>
          <input ref="passphrase" name="passphrase" type="password" autocomplete="off" maxlength="512" :disabled="Boolean(busy)" />
        </label>
        <div class="privacy-data-actions">
          <button class="secondary-button" type="button" @click="close">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="Boolean(busy)">
            {{ $t(busy === 'open' ? '正在读取…' : '查看内容') }}
          </button>
        </div>
      </form>

      <template v-if="preview">
        <p v-if="!result" class="privacy-data-note">{{ $tf('导出于 {time}', { time: exportedAt }) }}</p>
        <dl class="privacy-policy-metadata">
          <div v-for="row in rows" :key="row.kind">
            <dt>{{ $t(row.label) }}</dt>
            <dd>{{ row.text }}</dd>
          </div>
        </dl>
        <p v-if="preview.setAside && !result" class="privacy-data-warning">
          {{ $t('这台电脑上打不开的数据会先移到数据文件夹里的“unreadable-data”，不会删除。') }}
        </p>
        <p v-if="nothingNew && !result" class="privacy-data-note" role="status">
          {{ $t(rows.length ? '没有可以新增的内容。' : '这个文件里没有可以恢复的数据。') }}
        </p>
      </template>

      <p v-if="!result" class="privacy-data-note">
        {{ $t('AI 接口的 API Key、邮箱授权、浏览器登录状态和日历关联不在导出文件里，需要重新设置。Agent 任务摘要只供查看，不会恢复。') }}
      </p>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div v-if="preview" class="privacy-data-actions">
        <button v-if="!result" class="secondary-button" type="button" :disabled="Boolean(busy)" @click="close">{{ $t('取消') }}</button>
        <button v-if="result" class="primary-button" type="button" @click="close">{{ $t('完成') }}</button>
        <button v-else class="primary-button" type="button" :disabled="Boolean(busy) || nothingNew" @click="apply">
          {{ $t(busy === 'apply' ? '正在恢复…' : '恢复') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.data-restore-file { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.data-restore-name { min-width: 0; color: var(--text-soft); font-size: 12.5px; overflow-wrap: anywhere; }
.data-restore-form { display: flex; flex-direction: column; gap: 14px; }
</style>
