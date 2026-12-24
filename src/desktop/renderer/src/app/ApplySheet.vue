<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import ApplyJobPanel from "../apply/ApplyJobPanel.vue";
import ApplyQueueBar from "../apply/ApplyQueueBar.vue";
import ApplyQueueSummary from "../apply/ApplyQueueSummary.vue";
import { useEscapeLayer } from "../composables/use-escape-layer";
import type { AppShell } from "./use-app-shell";

/** Everything one application needs, beside whatever page it was opened from. */
const props = defineProps<{ shell: AppShell; jdId: string | undefined }>();
const {
  applicationRecorded, applyQueue, closeApply, endApplyQueue, nextApply, showRecorded, startChatFromApply,
} = props.shell;
const { moving, state, summary } = applyQueue;
/** The open job is the one the queue stands at; a single job opened meanwhile is not. */
const queued = computed(() => state.value && state.value.ids[state.value.index] === props.jdId ? state.value : undefined);
const sheet = useTemplateRef<HTMLElement>("sheet");

// The next job, or the sum, takes the place of the buttons that were pressed.
const armed = ref(true);
watch(() => summary.value ? "summary" : props.jdId, async () => {
  // Escape compares the fields with those of the job it first saw, so it starts over with each.
  armed.value = false;
  await nextTick();
  armed.value = true;
  // In a queue the place in it is what changed, so that is where the focus, and a screen reader, goes.
  (sheet.value?.querySelector<HTMLElement>(".apply-queue-position") ?? sheet.value)?.focus({ preventScroll: true });
});

useEscapeLayer(() => armed.value, closeApply, { dialog: true });
</script>

<template>
  <div class="apply-sheet-backdrop" @mousedown.self="closeApply">
    <!-- What is typed here is saved as it is typed; a form in it that is not says so itself. -->
    <section ref="sheet" class="apply-sheet" role="dialog" aria-modal="true" data-unsaved="false" tabindex="-1" :aria-label="$t('去投递')" data-testid="apply-sheet">
      <ApplyQueueSummary v-if="summary" :summary="summary" @view="showRecorded()" @close="closeApply" />
      <ApplyJobPanel
        v-else-if="jdId"
        :key="jdId"
        :inert="moving"
        :jd-id="jdId"
        :carried="queued?.carried"
        @close="closeApply"
        @used="applyQueue.carry"
        @recorded="applicationRecorded"
        @start-chat="startChatFromApply"
      >
        <template #queue="{ applied }">
          <ApplyQueueBar v-if="queued" :queue="queued" :applied="applied" :moving="moving"
            @next="nextApply" @end="endApplyQueue" @view="showRecorded" />
        </template>
      </ApplyJobPanel>
    </section>
  </div>
</template>
