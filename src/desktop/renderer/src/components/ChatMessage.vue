<script setup lang="ts">
import { Check, Copy, FileText, Pencil } from "@lucide/vue";
import { computed, ref } from "vue";
import type { ChatMessage } from "@desktop/types";

import { translateSentences } from "../i18n/host-sentences";
import { localeCode } from "../i18n/locale";
import MarkdownContent from "./MarkdownContent.vue";
import MessageUsage from "./MessageUsage.vue";

const props = defineProps<{
  message: ChatMessage;
  /** Offers to put the message back into the message box. */
  editable?: boolean;
  /** A reply cut off at its length limit can be taken up with one press. */
  canContinue?: boolean;
}>();
defineEmits<{ edit: []; more: [] }>();

/** What the host itself said is stored in Chinese; answers of the model stay as they are. */
const answer = computed(() => translateSentences(props.message.content));
const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | undefined;
const isFresh = Date.now() - Date.parse(props.message.createdAt) < 2000;

const completedTime = computed(() => {
  if (!props.message.completedAt) return "";
  return new Date(props.message.completedAt).toLocaleTimeString(localeCode(), {
    hour: "2-digit",
    minute: "2-digit",
  });
});

async function copyContent(): Promise<void> {
  try {
    await navigator.clipboard.writeText(answer.value);
  } catch {
    return;
  }
  copied.value = true;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copied.value = false;
  }, 1600);
}
</script>

<template>
  <article
    class="chat-message"
    :class="[`role-${message.role}`, { 'chrome-enter': isFresh }]"
    data-testid="chat-message"
    :data-message-id="message.id"
    :data-message-role="message.role"
  >
    <span class="sr-only">{{ message.role === 'user' ? $t('你说：') : $t('Coolto 回答：') }}</span>
    <div v-if="message.role === 'user'" class="user-message">
      <div
        v-if="message.attachments && message.attachments.length > 0"
        class="message-attachments"
      >
        <div
          v-for="attachment in message.attachments"
          :key="attachment.fileId"
          class="message-attachment"
          :class="`attachment-status-${attachment.status}`"
        >
          <FileText :size="12" :stroke-width="1.8" aria-hidden="true" />
          <span class="message-attachment-name">{{ attachment.filename }}</span>
        </div>
      </div>
      <div class="user-bubble">{{ message.content }}</div>
      <button
        v-if="editable"
        type="button"
        class="copy-button"
        :title="$t('编辑后重发')"
        :aria-label="$t('编辑后重发')"
        @click="$emit('edit')"
      >
        <Pencil :size="12" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>
    <template v-else>
      <MarkdownContent :content="answer" />
      <p v-if="message.cutOff" class="run-note" role="note">{{ $t('这条回答达到了模型一次能写的长度上限，没有写完。发送“继续”可以接着写。') }}</p>
      <p v-else-if="message.unfinished" class="run-note" role="note">{{ $t('这条回答没有写完，模型服务中途停止了。') }}</p>
      <button v-if="message.cutOff && canContinue" class="small-secondary-button" type="button" @click="$emit('more')">{{ $t('接着写') }}</button>
      <div v-if="message.completedAt" class="message-meta">
        <button
          type="button"
          class="copy-button"
          :title="$t('复制回答')"
          :aria-label="$t('复制回答')"
          @click="copyContent"
        >
          <Check v-if="copied" :size="12" :stroke-width="2" aria-hidden="true" />
          <Copy v-else :size="12" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <span class="message-completed-at">
          {{ $t('结束于') }} {{ completedTime }}
        </span>
        <MessageUsage v-if="message.usage" :usage="message.usage" />
      </div>
    </template>
  </article>
</template>
