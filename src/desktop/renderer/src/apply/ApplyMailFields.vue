<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { computed } from "vue";

import DialogSelect from "../components/DialogSelect.vue";
import { translateFormat } from "../i18n/locale";
import { unfilledParts } from "../../../../apply/unfilled-parts";

const props = defineProps<{
  recipient: string | null;
  attachmentName: string;
  subject: string;
  emails: readonly string[];
  missing: readonly string[];
}>();
defineEmits<{
  "update:recipient": [value: string];
  "update:attachmentName": [value: string];
  "update:subject": [value: string];
  copy: [text: string];
}>();

const open = computed(() => unfilledParts(`${props.subject}\n${props.attachmentName}`));
const hint = computed(() => open.value.length
  ? translateFormat("岗位要求写明 {parts}，请补上。", { parts: open.value.map((part) => part.replace(/[[\]]/gu, "")).join("、") }) : "");
</script>

<template>
  <section class="apply-section apply-fields">
    <div class="apply-field">
      <span id="apply-to">{{ $t('收件人') }}</span>
      <DialogSelect
        v-if="emails.length > 1" :model-value="recipient ?? ''" :options="emails.map((email) => ({ value: email, label: email }))"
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
        <input :value="subject" maxlength="300" @input="$emit('update:subject', ($event.target as HTMLInputElement).value)">
        <button class="apply-icon" type="button" :aria-label="$t('复制邮件标题')" :title="$t('复制邮件标题')" @click.prevent="$emit('copy', subject)">
          <Copy :size="14" aria-hidden="true" />
        </button>
      </span>
    </label>
    <label class="apply-field">
      <span>{{ $t('附件名') }}</span>
      <input :value="attachmentName" maxlength="200" @input="$emit('update:attachmentName', ($event.target as HTMLInputElement).value)">
    </label>
    <p v-if="hint" class="apply-warning" role="status">{{ hint }}</p>
  </section>
</template>
