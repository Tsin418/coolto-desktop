<script setup lang="ts">
import { Briefcase, FileText, Plus } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";

import type { ResumeChatReference } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import ResumePickerPopup from "./ResumePickerPopup.vue";

/** What a message can point at: a resume, or a saved job. */
defineProps<{ disabled?: boolean | undefined }>();
const emit = defineEmits<{ resume: [reference: ResumeChatReference]; job: [] }>();

const root = useTemplateRef<HTMLElement>("root");
const trigger = useTemplateRef<HTMLButtonElement>("trigger");
const open = ref(false);
const pickingResume = ref(false);

/** On `focusin`, not `focusout`: a menu that is gone before the focus has moved pulls it back. */
function closeOutside(event: Event): void {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}
/** The focus goes back first, so that the dialog returns it to a button that still exists. */
function choose(what: "resume" | "job"): void {
  trigger.value?.focus();
  open.value = false;
  if (what === "job") emit("job");
  else pickingResume.value = true;
}
function picked(reference: ResumeChatReference): void {
  pickingResume.value = false;
  emit("resume", reference);
}

useEscapeLayer(() => open.value, () => { open.value = false; trigger.value?.focus(); });
const LEAVING = ["click", "focusin"] as const;
onMounted(() => LEAVING.forEach((type) => window.addEventListener(type, closeOutside)));
onBeforeUnmount(() => LEAVING.forEach((type) => window.removeEventListener(type, closeOutside)));
</script>

<template>
  <div ref="root" class="composer-reference-menu">
    <button
      ref="trigger"
      class="icon-button"
      type="button"
      data-testid="composer-reference"
      :aria-label="$t('引用简历或岗位')"
      :title="$t('引用简历或岗位')"
      :aria-expanded="open"
      :disabled="disabled"
      @click="open = !open"
    >
      <Plus :size="17" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <div v-if="open" class="composer-reference-options">
      <button class="icon-label" type="button" data-testid="composer-reference-resume" @click="choose('resume')">
        <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />{{ $t('选择已有简历') }}
      </button>
      <button class="icon-label" type="button" data-testid="composer-reference-job" @click="choose('job')">
        <Briefcase :size="14" :stroke-width="1.8" aria-hidden="true" />{{ $t('选择已保存的岗位') }}
      </button>
    </div>
    <Transition name="overlay-fade">
      <ResumePickerPopup v-if="pickingResume" @select="picked" @close="pickingResume = false" />
    </Transition>
  </div>
</template>
