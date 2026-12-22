<script setup lang="ts">
import { CalendarClock, X } from "@lucide/vue";

import type { DesktopApi, MailConnectionView } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import MailSourceFields from "./MailSourceFields.vue";
import LoopDelegationReview from "./LoopDelegationReview.vue";
import { loopExpiry7And30Options, loopMailPollIntervalOptions } from "./loop-select-options";
import { useMailScheduleLoopDialog } from "./use-mail-schedule-loop-dialog";
import { useLoopDialogFocus } from "./use-loop-dialog-focus";

const props = defineProps<{
  api: DesktopApi;
  conversationId: string;
  connections: MailConnectionView[];
}>();
const emit = defineEmits<{ close: []; started: [taskId: string] }>();
const state = useMailScheduleLoopDialog({
  api: props.api, conversationId: props.conversationId,
  connections: props.connections, started: (taskId) => emit("started", taskId),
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
          <div><h2 id="mail-loop-title">{{ $t('定期检查收件箱') }}</h2>
            <p>{{ $t('Agent 按间隔读取新邮件，找到邀请和结果后请你确认。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="dismiss"><X :size="17" aria-hidden="true" /></button>
      </header>

      <form v-if="state.stage.value === 'configure'" class="loop-form" @submit.prevent="state.review">
        <label><span>{{ $t('任务目标') }}</span><input v-model="state.form.goal" data-loop-initial-focus maxlength="4000" required /></label>
        <MailSourceFields v-model:browser-webmail="state.form.browserWebmail" v-model:webmail="state.form.webmail"
          v-model:mail-connection-ids="state.form.mailConnectionIds" :connections="connections" />
        <fieldset><legend>{{ $t('识别方向') }}</legend><div class="loop-choice-row">
          <label><input v-model="state.form.received" type="checkbox" />{{ $t('收件') }}</label>
          <label><input v-model="state.form.sent" type="checkbox" :disabled="!state.form.browserWebmail" />{{ $t('发件') }}</label>
        </div></fieldset>
        <div class="loop-two-column">
          <label><span>{{ $t('检查间隔') }}</span><DialogSelect
            :model-value="String(state.form.pollIntervalMinutes)"
            :options="pollIntervalOptions"
            @update:model-value="state.form.pollIntervalMinutes = Number($event)"
          /></label>
          <label><span>{{ $t('授权有效期') }}</span><DialogSelect
            :model-value="String(state.form.expiryDays)"
            :options="expiryOptions"
            @update:model-value="state.form.expiryDays = Number($event)"
          /></label>
        </div>
        <p class="loop-rule">{{ $t('只读取邮件，不会发送或修改。投递状态和面试日程始终逐条确认。') }}</p>
      </form>
      <LoopDelegationReview v-else-if="state.proposal.value" :proposal="state.proposal.value" />
      <p v-if="state.error.value" class="form-error" role="alert">{{ $t(state.error.value) }}</p>
      <footer class="dialog-actions loop-dialog-actions">
        <button class="secondary-button" type="button" :disabled="state.busy.value" @click="state.stage.value === 'review' ? state.edit() : dismiss()">
          {{ $t(state.stage.value === 'review' ? '返回修改' : '暂不创建') }}</button>
        <button class="primary-button" type="button" :disabled="state.busy.value"
          @click="state.stage.value === 'review' ? state.start() : state.review()">
          {{ $t(state.busy.value ? '正在处理…' : state.stage.value === 'review' ? '确认并启动任务' : '检查授权') }}</button>
      </footer>
    </section>
  </div>
</template>
