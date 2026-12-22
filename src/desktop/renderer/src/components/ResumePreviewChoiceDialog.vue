<script setup lang="ts">
import type { ResumeLibraryEntry } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";

defineProps<{ entry: ResumeLibraryEntry }>();
const emit = defineEmits<{ close: []; local: []; cloud: [] }>();
useEscapeLayer(() => true, () => emit("close"), { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="$emit('close')">
    <section
      class="dialog-card"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('选择简历预览版本')"
    >
      <h2>{{ $t('选择预览版本') }}</h2>
      <p>{{ $tf('“{title}”的本地草稿与已保存的简历内容不同，请选择本次要查看的版本。', { title: resumeHostLabel(entry.displayTitle) }) }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="$emit('close')">
          {{ $t('取消') }}
        </button>
        <button class="secondary-button" type="button" @click="$emit('cloud')">
          {{ $t('预览已保存版本') }}
        </button>
        <button class="primary-button" type="button" @click="$emit('local')">
          {{ $t('预览本地草稿') }}
        </button>
      </div>
    </section>
  </div>
</template>
