<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import type { InterviewRound, Reminder, ReminderInput } from "@desktop/types";
import DialogSelect from "./DialogSelect.vue";
import { interviewRoundSelectOptions, recordToSelectOptions } from "./dialog-select-options";
import { reminderDayTime } from "../../../../tracker/reminder-schedule";
import { closeWhenUntouched } from "../tracker/close-when-untouched";
import { isoFromLocal, localDateTime, REMINDER_STATUS_LABELS } from "../tracker/tracker-child-labels";

const props = defineProps<{ reminder?: Reminder | undefined; subject?: string | undefined; interviews: InterviewRound[]; busy?: boolean; error?: string | undefined }>();
const emit = defineEmits<{ close: []; save: [value: ReminderInput] }>();
const reminderStatusOptions = recordToSelectOptions(REMINDER_STATUS_LABELS);
const interviewOptions = computed(() => interviewRoundSelectOptions(props.interviews));
const shownTime = localDateTime(props.reminder?.remindAt ?? new Date(Date.now() + 3_600_000).toISOString());
const form = reactive({
  interviewRoundId: props.reminder?.interviewRoundId ?? "", title: props.reminder?.title ?? "",
  remindAt: shownTime,
  status: props.reminder?.status ?? "scheduled",
});
const closeFromOutside = closeWhenUntouched(form, () => props.busy, () => emit("close"));
// A reminder moved to a time still to come has not been delivered: left as "delivered"
// it would never fire. The status field shows the change and can be set back.
watch(() => form.remindAt, (value) => {
  if (form.status === "delivered" && Date.parse(value) > Date.now()) form.status = "scheduled";
});
/** Only the day is shown and chosen; the time field keeps holding the full value. */
const dayOnly = ref(false);
const day = computed({
  get: () => form.remindAt.slice(0, 10),
  set: (value) => { form.remindAt = value && reminderDayTime(value); },
});
watch(dayOnly, (on) => { if (on) day.value = day.value; });
const passed = computed(() => form.status === "scheduled" && form.remindAt !== shownTime
  && Date.parse(form.remindAt) <= Date.now());
function save(): void {
  emit("save", { interviewRoundId: form.interviewRoundId || null, title: form.title,
    remindAt: form.remindAt === shownTime && props.reminder
      ? props.reminder.remindAt : isoFromLocal(form.remindAt)!,
    status: form.status,
    deliveredAt: form.status === "delivered"
      ? props.reminder?.deliveredAt ?? new Date().toISOString() : null });
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form class="dialog-card tracker-child-editor" role="dialog" aria-modal="true" aria-labelledby="tracker-child-title" @submit.prevent="save">
      <h2 id="tracker-child-title">{{ reminder ? $t('修改提醒') : $t('添加单次提醒') }}</h2>
      <p v-if="subject" class="tracker-dialog-subject">{{ subject }}</p>
      <div class="tracker-child-grid">
        <label class="wide"><span>{{ $t('提醒内容') }}</span><input v-model="form.title" maxlength="240" required /></label>
        <label v-if="dayOnly" class="wide"><span>{{ $t('提醒日期') }}</span><input v-model="day" type="date" required /></label>
        <label v-else class="wide"><span>{{ $t('提醒时间（本机时区）') }}</span><input v-model="form.remindAt" type="datetime-local" max="9999-12-31T23:59" required /></label>
        <label class="wide tracker-check-field">
          <input type="checkbox" :checked="dayOnly" @change="dayOnly = ($event.target as HTMLInputElement).checked" />
          <span>{{ $t('只选日期，当天 09:00 提醒') }}</span>
        </label>
        <label><span>{{ $t('关联面试') }}</span><DialogSelect v-model="form.interviewRoundId" :options="interviewOptions" /></label>
        <label><span>{{ $t('状态') }}</span><DialogSelect v-model="form.status" :options="reminderStatusOptions" /></label>
      </div>
      <p v-if="passed" class="tracker-child-hint" role="status">{{ $t('这个时间已经过去，保存后会马上提醒。') }}</p>
      <p class="tracker-child-hint">{{ $t('这是单次提醒；关闭应用期间最多补发 24 小时内错过的提醒。') }}</p>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions"><button class="secondary-button" type="button" @click="$emit('close')">{{ $t('取消') }}</button><button class="primary-button" :disabled="busy">{{ $t(busy ? '正在保存…' : '保存') }}</button></div>
    </form>
  </div>
</template>
