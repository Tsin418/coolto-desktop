<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";

import {
  EXPERIENCE_KIND_LABELS,
  experienceKind,
  type ExperienceKind,
  experienceFieldLabel,
} from "../../../../experience/experience-kind";
import {
  cloneExperienceDraft,
  experienceFormErrors,
  normalizeExperienceTags,
  patchForExperienceKind,
  sameExperienceDraft,
  type ExperienceFormDraft,
  type ExperienceFormErrors,
} from "../experiences/experience-form";
import DialogSelect from "./DialogSelect.vue";
import type { DialogSelectOption } from "./dialog-select-types";
import ExperienceDateFields from "./ExperienceDateFields.vue";
import ExperienceTagEditor from "./ExperienceTagEditor.vue";
import { translate } from "../i18n/locale";

const props = defineProps<{
  mode: "create" | "edit";
  initial: ExperienceFormDraft;
  busy?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{
  cancel: [];
  dirty: [value: boolean];
  review: [draft: ExperienceFormDraft];
}>();

const form = ref(cloneExperienceDraft(props.initial));
const errors = ref<ExperienceFormErrors>({});
const formElement = ref<HTMLFormElement>();
const titleField = ref<HTMLInputElement>();
// The button that opened the editor is gone; without this the focus fell back to the list.
onMounted(() => titleField.value?.focus());
const dirty = computed(() => !sameExperienceDraft(form.value, props.initial));
const errorList = computed(() => [...new Set(Object.values(errors.value))]);
const kind = computed(() => experienceKind(form.value));
const categoryOptions = computed<DialogSelectOption[]>(() =>
  Object.entries(EXPERIENCE_KIND_LABELS).map(([value, label]) => ({
    value,
    label: translate(label),
  })));

watch(dirty, (value) => emit("dirty", value), { immediate: true });

function patch(changes: Partial<ExperienceFormDraft>): void {
  form.value = { ...form.value, ...changes };
  for (const key of Object.keys(changes)) {
    delete errors.value[key as keyof ExperienceFormErrors];
  }
}

function updateTags(value: { tags: string[]; tagInput: string }): void {
  patch(value);
}

function updateKind(value: string): void {
  patch(patchForExperienceKind(value as ExperienceKind));
}

/** Sends the form to the change review; false when it shows what has to be corrected first. */
async function submit(): Promise<boolean> {
  form.value = {
    ...form.value,
    tags: normalizeExperienceTags(form.value.tags, form.value.tagInput),
    tagInput: "",
  };
  errors.value = experienceFormErrors(form.value);
  const firstField = Object.keys(errors.value)[0];
  if (firstField) {
    await nextTick();
    formElement.value
      ?.querySelector<HTMLElement>(`[data-field="${firstField}"]`)
      ?.focus();
    return false;
  }
  emit("review", cloneExperienceDraft(form.value));
  return true;
}

defineExpose({ submit });
</script>

<template>
  <form
    ref="formElement"
    class="experience-editor"
    :aria-label="mode === 'create' ? $t('新建经历') : $t('编辑经历')"
    @submit.prevent="submit"
  >
    <header class="experience-editor-header">
      <div>
        <h2>{{ mode === "create" ? $t('新建经历') : $t('编辑经历') }}</h2>
        <p>{{ $t('保存前会先展示实际变化，确认后才会保存到经历库。') }}</p>
      </div>
      <div class="experience-editor-actions">
        <button
          class="secondary-button"
          type="button"
          :disabled="busy"
          @click="$emit('cancel')"
        >
          {{ $t('取消') }}
        </button>
        <button
          class="primary-button"
          type="submit"
          :disabled="busy || (mode === 'edit' && !dirty)"
        >
          {{ busy ? $t('正在检查…') : $t('检查修改') }}
        </button>
      </div>
    </header>

    <div v-if="errorList.length" class="experience-form-error-summary" role="alert">
      <strong>{{ $t('请先修正以下内容') }}</strong>
      <span v-for="message in errorList" :key="message">{{ $t(message) }}</span>
    </div>
    <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>

    <div class="experience-editor-scroll app-scrollbar">
      <div class="experience-form-grid">
        <label class="experience-form-field">
          <span>{{ $t('类别') }}</span>
          <DialogSelect
            data-field="category"
            :model-value="kind"
            :options="categoryOptions"
            :disabled="busy"
            @update:model-value="updateKind"
          />
        </label>
        <label class="experience-form-field">
          <span>{{ $t('标题') }}</span>
          <input
            ref="titleField"
            data-field="title"
            :value="form.title"
            :disabled="busy"
            :aria-invalid="Boolean(errors.title)"
            :aria-describedby="errors.title && 'experience-error-title'"
            autocomplete="off"
            @input="patch({ title: ($event.target as HTMLInputElement).value })"
          />
          <small v-if="errors.title" id="experience-error-title" class="experience-field-error" aria-hidden="true">{{ $t(errors.title) }}</small>
        </label>
      </div>

      <div v-if="kind !== 'skills'" class="experience-form-grid experience-form-grid-three">
        <label v-for="field in ['organization', 'role', 'location'] as const"
          :key="field" class="experience-form-field">
          <span>{{ $t(field === "location" ? '地点' : experienceFieldLabel(kind, field)) }}</span>
          <input
            :data-field="field"
            :value="form[field]"
            :disabled="busy"
            :aria-invalid="Boolean(errors[field])"
            :aria-describedby="errors[field] && `experience-error-${field}`"
            autocomplete="off"
            @input="patch({ [field]: ($event.target as HTMLInputElement).value })"
          />
          <small v-if="errors[field]" :id="`experience-error-${field}`" class="experience-field-error" aria-hidden="true">{{ $t(errors[field]!) }}</small>
        </label>
      </div>

      <ExperienceDateFields
        v-if="kind !== 'skills'"
        :draft="form"
        :errors="errors"
        :disabled="busy"
        @update="patch"
      />
      <ExperienceTagEditor
        :tags="form.tags"
        :input="form.tagInput"
        :errors="errors"
        :disabled="busy"
        @update="updateTags"
      />

      <label class="experience-form-field">
        <span>{{ $t('经历正文') }}</span>
        <textarea
          data-field="content"
          :value="form.content"
          :disabled="busy"
          :aria-invalid="Boolean(errors.content)"
          :aria-describedby="errors.content && 'experience-error-content'"
          rows="10"
          @input="patch({ content: ($event.target as HTMLTextAreaElement).value })"
        />
        <small v-if="errors.content" id="experience-error-content" class="experience-field-error" aria-hidden="true">{{ $t(errors.content) }}</small>
      </label>
    </div>
  </form>
</template>
