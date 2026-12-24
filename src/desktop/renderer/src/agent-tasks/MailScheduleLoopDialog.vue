<script setup lang="ts">
import { CalendarClock, X } from "@lucide/vue";

import type { DesktopApi, MailConnectionView } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import MailSourceFields from "./MailSourceFields.vue";
import TaskDialogActions from "./TaskDialogActions.vue";
import TaskReview from "./TaskReview.vue";
import { loopExpiry7And30Options, loopMailPollIntervalOptions } from "./loop-select-options";
import { proposalReview } from "./proposal-review";
import { useMailScheduleLoopDialog } from "./use-mail-schedule-loop-dialog";
import { useLoopDialogFocus } from "./use-loop-dialog-focus";

const props = defineProps<{ api: DesktopApi; connections: MailConnectionView[] }>();
const emit = defineEmits<{ close: []; started: [taskId: string] }>();
const state = useMailScheduleLoopDialog({
  api: props.api, connections: props.connections, started: (taskId) => emit("started", taskId),
});
const pollIntervalOptions = loopMailPollIntervalOptions();
const expiryOptions = loopExpiry7And30Options();
function dismiss(): void { if (!state.busy.value) emit("close"); }
const focus = useLoopDialogFocus(dismiss);
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="dismiss">
    <section ref="dialog" class="dialog-card loop-dialog app-scrollbar" role="dialog" aria-modal="true"
      aria-labelledby="mail-loop-title" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><CalendarClock :size="17" aria-hidden="true" /></span>
          <div><h2 id="mail-loop-title">{{ $t('定时检查收件箱') }}</h2>
            <p>{{ $t('按间隔看一次新邮件，找到面试邀请和结果就请你确认。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="dismiss"><X :size="17" aria-hidden="true" /></button>
      </header>

      <form v-if="state.stage.value === 'configure'" class="loop-form" @submit.prevent="state.review">
        <label><span>{{ $t('要做什么') }}</span><input v-model="state.form.goal" data-loop-initial-focus maxlength="4000" required /></label>
        <MailSourceFields v-model:browser-webmail="state.form.browserWebmail" v-model:webmail="state.form.webmail"
          v-model:mail-connection-ids="state.form.mailConnectionIds" :connections="connections" />
        <fieldset><legend>{{ $t('看哪些邮件') }}</legend><div class="loop-choice-row">
          <label><input v-model="state.form.received" type="checkbox" />{{ $t('收到的') }}</label>
          <label><input v-model="state.form.sent" type="checkbox" :disabled="!state.form.browserWebmail" />{{ $t('发出的（只能用网页邮箱）') }}</label>
        </div></fieldset>
        <div class="loop-two-column">
          <label><span>{{ $t('检查间隔') }}</span><DialogSelect
            :model-value="String(state.form.pollIntervalMinutes)"
            :options="pollIntervalOptions"
            @update:model-value="state.form.pollIntervalMinutes = Number($event)"
          /></label>
          <label><span>{{ $t('最多运行多久') }}</span><DialogSelect
            :model-value="String(state.form.validDays)"
            :options="expiryOptions"
            @update:model-value="state.form.validDays = Number($event)"
          /></label>
        </div>
      </form>
      <TaskReview v-else-if="state.proposal.value" class="loop-review" :review="proposalReview(state.proposal.value)" />
      <p v-if="state.error.value" class="form-error" role="alert">{{ $t(state.error.value) }}</p>
      <TaskDialogActions :stage="state.stage.value" :busy="state.busy.value"
        @cancel="dismiss" @back="state.edit" @next="state.review" @start="state.start" />
    </section>
  </div>
</template>
