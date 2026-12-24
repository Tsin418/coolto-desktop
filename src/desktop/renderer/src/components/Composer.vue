<script setup lang="ts">
import { ArrowUp, FileText, Paperclip, Square } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import ComposerAttachment from "./ComposerAttachment.vue";
import ComposerJobContext from "./ComposerJobContext.vue";
import ComposerReferenceMenu from "./ComposerReferenceMenu.vue";
import ComposerResumeContext from "./ComposerResumeContext.vue";
import IconButton from "./IconButton.vue";
import type { ResumeChatReference } from "@desktop/types";
import { keepUnsentText, subscribeComposerDraft, takeUnsentText } from "../chat/composer-draft-channel";
import { subscribeResumeReference } from "../resume-workspace/resume-reference-channel";
import { translate } from "../i18n/locale";
import { isImeComposing } from "../lib/ime-keyboard";
import { useComposerDrop } from "../chat/use-composer-drop";
import { useGuidedComposer } from "../chat/use-guided-composer";
import type { JobStep } from "../chat/job-steps";
import type { ComposerProps } from "./composer-props";

const props = defineProps<ComposerProps>();

const emit = defineEmits<{
  send: [text: string, reference?: ResumeChatReference];
  cancel: [];
  selectAttachment: [];
  /** `alone`: still nothing typed, picked or sent that says what the file is for. */
  selectAttachmentFile: [file: File, others: number, alone: () => boolean];
  removeAttachment: [];
  clearResumeContext: [];
  requestLocalCopy: [];
  focus: [];
  /** The user wants to point at a saved job. */
  pickJob: [];
  clearJob: [];
  jobStep: [step: JobStep];
}>();

/** What a file sent without a word asks for: the two things a file here is for. */
const ATTACHMENT_ONLY_TEXT = "请看这份附件：如果是我的经历材料，就整理进我的经历；如果是岗位描述，就帮我保存这个岗位。";
const text = ref(props.guided ? "" : takeUnsentText());
const reference = ref<ResumeChatReference>();
const textarea = useTemplateRef<HTMLTextAreaElement>("textarea");
/** A message is about one thing: a job that was picked comes before the resume on screen. */
const effectiveReference = computed(() => props.job ? undefined : reference.value ?? props.resumeContext);
watch(() => props.job, (job) => { if (job) reference.value = undefined; });
let unsubscribeReference: (() => void) | undefined;
let unsubscribeDraft: (() => void) | undefined;

const {
  dragActive,
  handleDragLeave,
  handleDragOver,
  handleDrop,
  handleFileInput,
  handlePaste,
} = useComposerDrop({
  selectAttachmentFile: (file, others) =>
    emit("selectAttachmentFile", file, others, () => !(text.value.trim() || effectiveReference.value || props.job || props.running)),
  blocked: () => Boolean(props.disabled || props.running || props.guided),
  selectResumeReference: pickResume,
});

onMounted(() => {
  unsubscribeReference = subscribeResumeReference(pickResume);
  unsubscribeDraft = subscribeComposerDraft(fillDraft);
  resize();
});

onBeforeUnmount(() => {
  unsubscribeReference?.();
  unsubscribeDraft?.();
  if (!props.guided) keepUnsentText(text.value);
});

function resize(): void {
  const element = textarea.value;
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
}
function fillDraft(value: string, { append = false } = {}): void {
  text.value = append && text.value.trim() ? `${text.value.trim()}\n\n${value}` : value;
  void nextTick(() => { resize(); textarea.value?.focus(); });
}
const guidance = useGuidedComposer({
  preset: () => props.guidedText,
  text,
  resized: () => void nextTick(resize),
});

function send(): void {
  const value = text.value.trim() || (props.attachment ? translate(ATTACHMENT_ONLY_TEXT) : "");
  if (!value || props.disabled || props.running || guidance.typing.value) return;
  emit("send", value, effectiveReference.value);
  text.value = "";
  reference.value = undefined;
  void nextTick(resize);
}

function clearReference(): void {
  if (reference.value) reference.value = undefined;
  else emit("clearResumeContext");
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter" && !event.shiftKey && !isImeComposing(event)) {
    event.preventDefault();
    send();
  }
}

function pickResume(selected: ResumeChatReference): void {
  emit("clearJob");
  selectReference(selected);
}

function selectReference(selected: ResumeChatReference): void {
  reference.value = structuredClone(selected);
  if (!text.value.trim()) text.value = translate("请帮我修改这部分内容");
  void nextTick(() => {
    resize();
    textarea.value?.focus();
  });
}

</script>

<template>
  <footer class="composer-dock" data-testid="chat-composer">
    <slot name="above" />
    <div
      class="composer"
      data-testid="chat-composer-surface"
      :class="{ 'drag-active': dragActive, 'guided-highlight': guidedHighlight }"
      @dragenter.prevent="dragActive = true"
      @dragover="handleDragOver"
      @dragleave="handleDragLeave"
      @drop="handleDrop"
    >
      <div v-if="dragActive" class="composer-drop-hint">
        <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('松开后引用到聊天') }}
      </div>
      <ComposerAttachment
        v-if="attachment"
        :attachment="attachment"
        :running="running"
        @remove="$emit('removeAttachment')"
      />
      <p
        v-if="attachmentError"
        class="composer-attachment-error"
        data-testid="chat-composer-attachment-error"
      >
        {{ attachmentError }}
      </p>
      <slot name="notice" />
      <ComposerJobContext
        v-if="job"
        :job="job"
        :busy="disabled || running"
        @clear="$emit('clearJob')"
        @step="$emit('jobStep', $event)"
      />
      <ComposerResumeContext
        v-else-if="effectiveReference"
        :reference="effectiveReference"
        :context="!reference && Boolean(resumeContext)"
        :copy-requested="cloudCopyRequested"
        @clear="clearReference"
        @create-local-copy="$emit('requestLocalCopy')"
      />
      <input
        hidden
        type="file"
        tabindex="-1"
        aria-hidden="true"
        data-testid="chat-composer-file"
        accept=".pdf,.docx,.txt,.md,.markdown,.png,.jpg,.jpeg"
        @change="handleFileInput"
      />
      <textarea
        ref="textarea"
        v-model="text"
        rows="1"
        data-testid="chat-composer-input"
        :aria-label="$t('消息输入框')"
        :placeholder="$t('给 Coolto 发消息…')"
        :disabled="disabled"
        :readonly="guided"
        @input="resize"
        @focus="$emit('focus')"
        @keydown="handleKeydown"
        @paste="handlePaste"
      />
      <div class="composer-actions">
        <div class="composer-left">
          <ComposerReferenceMenu
            :disabled="disabled || running || guided"
            @resume="pickResume"
            @job="$emit('pickJob')"
          />
          <IconButton
            :icon="Paperclip"
            :label="$t('选择经历材料')"
            :disabled="disabled || running || attachmentBusy || guided"
            :size="17"
            @click="$emit('selectAttachment')"
          />
        </div>
        <button
          v-if="running"
          class="send-button"
          type="button"
          data-testid="chat-composer-stop"
          :aria-label="$t('停止生成')"
          :title="$t('停止生成')"
          @click="$emit('cancel')"
        >
          <Square :size="13" fill="currentColor" :stroke-width="2" />
        </button>
        <button
          v-else
          class="send-button"
          type="button"
          data-testid="chat-composer-send"
          :aria-label="$t('发送')"
          :title="$t('发送')"
          :disabled="disabled || guidance.typing.value || !(text.trim() || attachment)"
          @click="send"
        >
          <ArrowUp :size="17" :stroke-width="2.2" />
        </button>
      </div>
    </div>
  </footer>
</template>
