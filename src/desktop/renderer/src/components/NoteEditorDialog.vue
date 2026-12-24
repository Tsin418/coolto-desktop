<script setup lang="ts">
import { computed, reactive } from "vue";
import type { ApplicationNote, InterviewRound, NoteInput } from "@desktop/types";
import DialogSelect from "./DialogSelect.vue";
import { interviewRoundSelectOptions, recordToSelectOptions } from "./dialog-select-options";
import { closeWhenUntouched } from "../tracker/close-when-untouched";
import { NOTE_TYPE_LABELS } from "../tracker/tracker-child-labels";

const props = defineProps<{ note?: ApplicationNote | undefined; subject?: string | undefined; interviews: InterviewRound[]; busy?: boolean; error?: string | undefined }>();
const emit = defineEmits<{ close: []; save: [value: NoteInput] }>();
const noteTypeOptions = recordToSelectOptions(NOTE_TYPE_LABELS);
const interviewOptions = computed(() => interviewRoundSelectOptions(props.interviews));
const form = reactive({ interviewRoundId: props.note?.interviewRoundId ?? "", noteType: props.note?.noteType ?? "general", content: props.note?.content ?? "" });
const closeFromOutside = closeWhenUntouched(form, () => props.busy, () => emit("close"));
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form class="dialog-card tracker-child-editor" role="dialog" aria-modal="true" aria-labelledby="tracker-child-title" @submit.prevent="$emit('save', { interviewRoundId: form.interviewRoundId || null, noteType: form.noteType, content: form.content })">
      <h2 id="tracker-child-title">{{ note ? $t('修改笔记') : $t('添加笔记') }}</h2>
      <p v-if="subject" class="tracker-dialog-subject">{{ subject }}</p>
      <div class="tracker-child-grid">
        <label><span>{{ $t('类型') }}</span><DialogSelect v-model="form.noteType" :options="noteTypeOptions" /></label>
        <label><span>{{ $t('关联面试') }}</span><DialogSelect v-model="form.interviewRoundId" :options="interviewOptions" /></label>
        <label class="wide"><span>{{ $t('正文') }}</span><textarea v-model="form.content" rows="8" maxlength="50000" required /></label>
      </div>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions"><button class="secondary-button" type="button" @click="$emit('close')">{{ $t('取消') }}</button><button class="primary-button" :disabled="busy">{{ $t(busy ? '正在保存…' : '保存') }}</button></div>
    </form>
  </div>
</template>
