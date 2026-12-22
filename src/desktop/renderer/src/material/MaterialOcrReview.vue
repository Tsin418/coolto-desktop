<script setup lang="ts">
import { AlertTriangle, CheckCircle2 } from "@lucide/vue";
import { ref, watch } from "vue";

import type { MaterialView } from "@desktop/types/material";

const props = defineProps<{ material: MaterialView; busy?: boolean }>();
const emit = defineEmits<{ confirm: [text?: string] }>();
const text = ref("");
const edited = ref(false);

// The recognized text arrives with the details; what the user already corrected stays.
watch(() => props.material.text, (value) => {
  if (!edited.value) text.value = value ?? "";
}, { immediate: true });

function confirm(): void {
  const corrected = text.value.trim();
  emit("confirm", corrected && corrected !== props.material.text?.trim() ? corrected : undefined);
}
</script>

<template>
  <section class="material-ocr-review" aria-labelledby="material-ocr-title">
    <header>
      <div class="material-section-heading">
        <AlertTriangle v-if="material.needsUserConfirmation" :size="16" aria-hidden="true" />
        <CheckCircle2 v-else :size="16" aria-hidden="true" />
        <h3 id="material-ocr-title">{{ material.needsUserConfirmation ? $t('OCR 需要确认') : $t('OCR 已完成') }}</h3>
      </div>
      <span v-if="material.ocrConfidence !== null" class="material-confidence">
        {{ $t('置信度') }} {{ Math.round(material.ocrConfidence * 100) }}%
      </span>
    </header>
    <template v-if="material.needsUserConfirmation">
      <p class="material-review-note">
        {{ $t('请对照原件改正识别错的字，再确认。') }}
        {{ $t('低置信片段在确认前不会作为可靠事实进入经历、简历或面试。') }}
      </p>
      <textarea
        v-model="text"
        class="material-review-editor"
        rows="12"
        :disabled="busy"
        :placeholder="$t('没有识别出文字，可以在这里输入')"
        :aria-label="$t('修正 OCR 文本')"
        @input="edited = true"
      />
      <button class="secondary-button" type="button" :disabled="busy || !text.trim()" @click="confirm">
        {{ busy ? $t('正在保存…') : $t('确认 OCR 结果') }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.material-ocr-review { display: grid; gap: 10px; padding: 14px 0; border-top: 1px solid var(--border); }
.material-ocr-review header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.material-section-heading { display: flex; align-items: center; gap: 7px; }
.material-section-heading h3 { margin: 0; font-size: 13px; }
.material-confidence { color: var(--muted); font-size: 11px; }
.material-review-note { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
.material-review-editor { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid var(--border); border-radius: 9px; background: var(--bg); color: var(--text); font: inherit; font-size: 12.5px; line-height: 1.55; resize: vertical; }
.material-review-editor:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
.material-ocr-review > button { justify-self: start; }
</style>
