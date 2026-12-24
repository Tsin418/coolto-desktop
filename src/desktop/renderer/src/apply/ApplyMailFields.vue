<script setup lang="ts">
import { Copy, Files, FolderOpen } from "@lucide/vue";
import { computed } from "vue";

import DialogSelect from "../components/DialogSelect.vue";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { unfilledParts } from "../../../../apply/unfilled-parts";

const props = defineProps<{
  recipient: string | null;
  attachmentName: string;
  subject: string;
  emails: readonly string[];
  /** Brackets in the name of the job are not gaps. */
  jobName: string;
  hasResume: boolean;
  /** No name is saved to put into the title and the file name. */
  unnamed?: boolean | undefined;
  // The resume row above already offers to show an exported file.
  exported: boolean;
  busy: boolean;
}>();
/** Not on Linux, which has no common way to put a file on the clipboard. */
const copiesFiles = desktopApi.platform !== "linux";
defineEmits<{
  "update:recipient": [value: string];
  "update:attachmentName": [value: string];
  "update:subject": [value: string];
  copy: [text: string];
  copyFile: [];
  showFile: [];
}>();

const open = computed(() => unfilledParts(`${props.subject}\n${props.attachmentName}`, props.jobName));
const hint = computed(() => open.value.length
  ? translateFormat("还有要补上的内容：{parts}", { parts: open.value.map((part) => part.replace(/[[\]{}<>]/gu, "")).join(translate("、")) }) : "");
</script>

<template>
  <section class="apply-section apply-fields">
    <div class="apply-field">
      <span id="apply-to">{{ $t('收件人') }}</span>
      <DialogSelect
        v-if="emails.length > 1 || (emails.length && !recipient)" :model-value="recipient ?? ''" :options="emails.map((email) => ({ value: email, label: email }))"
        :aria-label="$t('收件人')" :placeholder="$t('选一个邮箱')" @update:model-value="$emit('update:recipient', $event)"
      />
      <p v-else-if="recipient" class="apply-value">
        {{ recipient }}
        <button class="apply-icon" type="button" :aria-label="$t('复制收件人')" :title="$t('复制收件人')" @click="$emit('copy', recipient)">
          <Copy :size="14" aria-hidden="true" />
        </button>
      </p>
      <p v-else class="apply-note">{{ $t('岗位描述里没有写邮箱，收件人由你在邮件里填写。') }}</p>
    </div>
    <label class="apply-field">
      <span>{{ $t('邮件标题') }}</span>
      <span class="apply-with-copy">
        <input :value="subject" maxlength="150" @input="$emit('update:subject', ($event.target as HTMLInputElement).value)">
        <button class="apply-icon" type="button" :aria-label="$t('复制邮件标题')" :title="$t('复制邮件标题')" @click.prevent="$emit('copy', subject)">
          <Copy :size="14" aria-hidden="true" />
        </button>
      </span>
    </label>
    <label class="apply-field">
      <span>{{ $t('附件名') }}</span>
      <input :value="attachmentName" maxlength="200" @input="$emit('update:attachmentName', ($event.target as HTMLInputElement).value)">
    </label>
    <div v-if="hasResume" class="apply-row">
      <button v-if="copiesFiles" class="small-secondary-button icon-label" type="button" :disabled="busy" @click="$emit('copyFile')">
        <Files :size="14" aria-hidden="true" />{{ $t('复制简历文件') }}
      </button>
      <button v-if="!exported" class="small-secondary-button icon-label" type="button" :disabled="busy" @click="$emit('showFile')">
        <FolderOpen :size="14" aria-hidden="true" />{{ $t('在文件夹里显示简历') }}
      </button>
    </div>
    <p v-if="hint" class="apply-warning" role="status">{{ hint }}</p>
    <p v-if="unnamed" class="apply-warning" role="status">{{ $t('还没填姓名，邮件标题和附件名里没有你的名字。在左下角「个人信息」里填上。') }}</p>
  </section>
</template>
