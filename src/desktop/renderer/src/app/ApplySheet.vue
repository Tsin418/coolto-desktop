<script setup lang="ts">
import ApplyJobPanel from "../apply/ApplyJobPanel.vue";
import { useEscapeLayer } from "../composables/use-escape-layer";
import type { AppShell } from "./use-app-shell";

/** Everything one application needs, beside whatever page it was opened from. */
const props = defineProps<{ shell: AppShell; jdId: string }>();
const { applicationRecorded, closeApply, recordFromApply, startChatFromApply } = props.shell;

useEscapeLayer(() => true, closeApply, { dialog: true });
</script>

<template>
  <div class="apply-sheet-backdrop" @mousedown.self="closeApply">
    <section class="apply-sheet" role="dialog" aria-modal="true" :aria-label="$t('去投递')" data-testid="apply-sheet">
      <ApplyJobPanel
        :key="jdId"
        :jd-id="jdId"
        @close="closeApply"
        @recorded="applicationRecorded"
        @record="recordFromApply"
        @start-chat="startChatFromApply"
      />
    </section>
  </div>
</template>
