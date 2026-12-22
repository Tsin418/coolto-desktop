<script setup lang="ts">
import { computed } from "vue";

import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { translate } from "../i18n/locale";
import { shortfallReasons } from "../resume-workspace/resume-quality-mark";
import type { ResumeDeliveryConfirmation } from "../resume-workspace/use-resume-delivery";
import { resumeBlockedReason } from "../../../../resume/workspace/blocked-reason";

const props = defineProps<{ confirmation: ResumeDeliveryConfirmation }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
const focus = useLoopDialogFocus(() => emit("close"));

const saving = computed(() => props.confirmation.action === "save");
const reasons = computed(() => shortfallReasons(props.confirmation.shortfalls));
const nextStep = computed(() => {
  const blockers = props.confirmation.shortfalls.map((code) => ({ code }));
  return translate(resumeBlockedReason({ blockers, violations: [], pendingChange: false })?.nextStep ?? "");
});
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="$emit('close')">
    <section
      ref="dialog"
      class="dialog-card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="resume-below-standard-title"
      aria-describedby="resume-below-standard-reasons"
      data-testid="resume-below-standard-dialog"
      @keydown="focus.keydown"
    >
      <h2 id="resume-below-standard-title">{{ $t('这份简历未达标') }}</h2>
      <div id="resume-below-standard-reasons">
        <ul class="below-standard-reasons">
          <li v-for="reason in reasons" :key="reason">{{ reason }}</li>
        </ul>
        <p>{{ nextStep }}</p>
        <p v-if="saving">
          {{ $t('保存后，简历库会一直标着“未达标”和这些原因。') }}
          <template v-if="confirmation.replaces">{{ $t('简历库里已保存的内容会被替换。') }}</template>
        </p>
        <p v-else>{{ $t('导出的 PDF 上不会有“未达标”字样，请自己判断是否使用。') }}</p>
      </div>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" data-loop-initial-focus @click="$emit('close')">
          {{ $t('取消') }}
        </button>
        <button class="primary-button" type="button" @click="$emit('confirm')">
          {{ saving ? $t('仍要保存') : $t('仍要导出') }}
        </button>
      </div>
    </section>
  </div>
</template>
