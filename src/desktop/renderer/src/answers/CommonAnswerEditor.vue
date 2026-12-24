<script setup lang="ts">
import { Sparkles } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from "vue";

import { ANSWER_CATEGORY_LABELS, ANSWER_TEXT_LIMIT, type AnswerVaultCategory } from "../../../../agent-task/answer-vault-types";
import DialogSelect from "../components/DialogSelect.vue";
import WritingError from "../components/WritingError.vue";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { isImeComposing } from "../lib/ime-keyboard";
import { answerProblem, canDraftAnswer, type AnswerDraft } from "./answer-form";

const props = defineProps<{ draft: AnswerDraft; changed: boolean; busy: boolean; canAskModel: boolean; error?: string | undefined }>();
const emit = defineEmits<{ save: [draft: AnswerDraft]; cancel: [] }>();

/** Written straight into the draft of the page, which outlives this form. */
const form = props.draft;
const id = useId();
const root = ref<HTMLFormElement>();
const checked = ref(false);
const drafting = ref(false);
const draftError = ref<string>();
/** The user's own words, back with one click after a written draft took their place. */
const replaced = ref<string>();
const problem = computed(() => checked.value ? answerProblem(form) : undefined);
const categories = computed(() => (Object.keys(ANSWER_CATEGORY_LABELS) as AnswerVaultCategory[])
  .map((value) => ({ value, label: translate(ANSWER_CATEGORY_LABELS[value]) })));
const offersDraft = computed(() => props.canAskModel && canDraftAnswer(form.category) && Boolean(form.question.trim()));
let gone = false;

onMounted(() => {
  const field = root.value?.querySelector<HTMLElement>(form.question ? "textarea[name=answer]" : "input[name=question]");
  field?.focus();
});
onBeforeUnmount(() => { gone = true; });

function submit(): void {
  checked.value = true;
  const found = answerProblem(form);
  if (!found) return emit("save", form);
  void nextTick(() => root.value?.querySelector<HTMLElement>(`[name=${found.field}]`)?.focus());
}

async function writeDraft(): Promise<void> {
  drafting.value = true; draftError.value = undefined;
  const before = form.answer;
  try {
    const { text } = await desktopApi.answers.draft({ category: form.category, question: form.question });
    // After a look at another page nobody can take the words back that a draft would replace.
    if (form.answer !== before || (gone && before)) return;
    replaced.value = before || undefined;
    form.answer = text;
  } catch (reason) {
    draftError.value = desktopErrorMessage(reason);
  } finally { drafting.value = false; }
}

function onKeydown(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); }
  else if (event.key === "Escape" && !props.changed) { event.preventDefault(); emit("cancel"); }
}
</script>

<template>
  <form ref="root" class="answer-editor page-fields" :data-unsaved="changed" :aria-label="$t(form.id ? '修改回答' : '新增回答')" novalidate @submit.prevent="submit" @keydown="onKeydown">
    <div class="answer-editor-row">
      <label class="page-field answer-editor-question">
        <span>{{ $t('问题') }}</span>
        <input v-model="form.question" name="question" autocomplete="off" :disabled="busy" :placeholder="$t('网申表里的原题，例如：为什么想加入我们公司？')" :aria-invalid="problem?.field === 'question'" :aria-describedby="problem?.field === 'question' ? `${id}-problem` : undefined">
      </label>
      <div class="page-field">
        <span aria-hidden="true">{{ $t('类别') }}</span>
        <DialogSelect v-model="form.category" :options="categories" :disabled="busy" :aria-label="$t('类别')" />
      </div>
    </div>
    <label class="page-field">
      <span>{{ $t('回答') }}</span>
      <textarea v-model="form.answer" name="answer" rows="6" :disabled="busy || drafting" :aria-busy="drafting" :placeholder="$t('写下你想直接填进表里的话')" :aria-invalid="problem?.field === 'answer'" :aria-describedby="problem?.field === 'answer' ? `${id}-problem` : `${id}-count`" />
    </label>
    <div class="answer-editor-tools">
      <button v-if="offersDraft" class="small-secondary-button icon-label" type="button" :disabled="busy || drafting" @click="writeDraft">
        <Sparkles :size="14" aria-hidden="true" />
        <span aria-live="polite">{{ $t(drafting ? '正在起草…' : '根据我的经历起草') }}</span>
      </button>
      <button v-if="replaced !== undefined" class="small-secondary-button" type="button" :disabled="busy || drafting" @click="form.answer = replaced; replaced = undefined">{{ $t('换回我写的') }}</button>
      <small :id="`${id}-count`" class="answer-editor-count">{{ $tf('{count} / {limit} 字', { count: form.answer.trim().length, limit: ANSWER_TEXT_LIMIT }) }}</small>
    </div>
    <p v-if="offersDraft" class="answer-note">{{ $t('起草会把你的经历发给你设置的模型。初稿只是起点，改成自己的话再保存。') }}</p>
    <label class="page-field">
      <span>{{ $t('只用于这些网站（可不填）') }}</span>
      <input v-model="form.sites" name="sites" autocomplete="off" spellcheck="false" :disabled="busy" :placeholder="$t('例如：careers.example.com，多个用逗号隔开')" :aria-invalid="problem?.field === 'sites'" :aria-describedby="problem?.field === 'sites' ? `${id}-problem` : undefined">
    </label>
    <p v-if="problem" :id="`${id}-problem`" class="form-error" role="alert">{{ problem.text }}</p>
    <p v-else-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
    <WritingError v-else-if="draftError && offersDraft" :message="draftError" @retry="writeDraft" />
    <div class="answer-editor-actions">
      <button class="secondary-button" type="button" :disabled="busy" @click="emit('cancel')">{{ $t('取消') }}</button>
      <button class="primary-button" type="submit" :disabled="busy || drafting">{{ $t(busy ? '正在保存…' : '保存') }}</button>
    </div>
  </form>
</template>
