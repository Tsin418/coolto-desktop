<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed, reactive, ref } from "vue";
import type { ApplicationStatus, InterviewInput, InterviewRound } from "@desktop/types";
import DialogSelect from "./DialogSelect.vue";
import { recordToSelectOptions } from "./dialog-select-options";
import { isIanaTimeZone } from "../../../../tracker/zoned-instant";
import { STATUS_LABELS } from "../tracker/application-labels";
import { CANCEL_REASONS, type CancelReason } from "../tracker/cancel-reasons";
import { translate } from "../i18n/locale";
import { closeWhenUntouched } from "../tracker/close-when-untouched";
import { useInterviewClashes } from "../tracker/interview-clash-warnings";
import { timeZoneOptions } from "../tracker/interview-time-zones";
import { dayTime } from "../tracker/schedule-time";
import { INTERVIEW_STATUS_LABELS, INTERVIEW_TYPE_LABELS, isoFromLocal, localDateTime } from "../tracker/tracker-child-labels";

const props = defineProps<{
  interview?: InterviewRound | undefined;
  /** The application the interview belongs to: its own rounds are no clash. */
  applicationId?: string | undefined;
  subject?: string | undefined;
  nextRound: number;
  /** Set when this new interview can also move the application on to 面试. */
  advanceFrom?: ApplicationStatus | undefined;
  busy?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{ close: []; save: [value: InterviewInput, advance: boolean, reason?: CancelReason] }>();
const interviewTypeOptions = recordToSelectOptions(INTERVIEW_TYPE_LABELS);
const interviewStatusOptions = recordToSelectOptions(INTERVIEW_STATUS_LABELS);
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const timezone = props.interview?.timezone ?? localZone;
// Rows saved before zones were checked may name one Intl does not know; those are shown on
// this computer's clock and keep their zone until the user picks another.
const shownZone = isIanaTimeZone(timezone) ? timezone : localZone;
const shownTime = localDateTime(props.interview?.scheduledAt, shownZone);
const form = reactive({
  roundNumber: props.interview?.roundNumber ?? props.nextRound,
  interviewType: props.interview?.interviewType ?? "video",
  scheduledAt: shownTime,
  timezone: shownZone,
  durationMinutes: props.interview?.durationMinutes?.toString() ?? "60",
  locationOrLink: props.interview?.locationOrLink ?? "",
  interviewer: props.interview?.interviewer ?? "",
  status: props.interview?.status ?? "scheduled",
});
const closeFromOutside = closeWhenUntouched(form, () => props.busy, () => emit("close"));
/** Asked only when this save is the one that calls the interview off. */
const callingOff = computed(() => form.status === "canceled" && Boolean(props.interview) && props.interview!.status !== "canceled");
const reason = ref<CancelReason | "">("");
const reasonOptions = [{ value: "", label: translate("不记原因") }, ...recordToSelectOptions(CANCEL_REASONS)];
/** Undefined until the user decides: a test sent to every applicant is no interview yet. */
const chosenAdvance = ref<boolean>();
const advance = computed({
  get: () => chosenAdvance.value ?? form.interviewType !== "assessment",
  set: (value) => { chosenAdvance.value = value; },
});

/** An untouched field keeps its exact instant (seconds, a repeated hour at a DST change). */
const instant = computed(() => {
  if (form.scheduledAt === shownTime && form.timezone === shownZone) return props.interview?.scheduledAt ?? null;
  try { return isoFromLocal(form.scheduledAt, form.timezone); } catch { return undefined; }
});
const zones = computed(() => timeZoneOptions([localZone, shownZone], instant.value ?? null));
const clashesOf = useInterviewClashes();
const clashes = computed(() => form.status !== "scheduled" ? [] : clashesOf({
  id: props.interview?.id ?? "", applicationId: props.applicationId ?? "",
  scheduledAt: instant.value ?? null, durationMinutes: Number(form.durationMinutes) || null,
}));

function save(): void {
  if (instant.value === undefined) return;
  emit("save", {
    roundNumber: Number(form.roundNumber), interviewType: form.interviewType,
    scheduledAt: instant.value,
    timezone: form.timezone === shownZone ? timezone : form.timezone,
    durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
    locationOrLink: form.locationOrLink || null, interviewer: form.interviewer || null,
    status: form.status,
  }, Boolean(props.advanceFrom) && advance.value, callingOff.value && reason.value ? reason.value : undefined);
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form class="dialog-card tracker-child-editor" role="dialog" aria-modal="true" aria-labelledby="tracker-child-title" @submit.prevent="save">
      <h2 id="tracker-child-title">{{ interview ? $t('修改面试') : $t('安排面试') }}</h2>
      <p v-if="subject" class="tracker-dialog-subject">{{ subject }}</p>
      <div class="tracker-child-grid">
        <label><span>{{ $t('轮次') }}</span><input v-model.number="form.roundNumber" type="number" min="1" required /></label>
        <label><span>{{ $t('类型') }}</span><DialogSelect v-model="form.interviewType" :options="interviewTypeOptions" /></label>
        <label><span>{{ $t('面试时间') }}</span><input v-model="form.scheduledAt" type="datetime-local" max="9999-12-31T23:59" /></label>
        <label><span>{{ $t('时区') }}</span><DialogSelect v-model="form.timezone" :options="zones" /></label>
        <p v-if="instant && form.timezone !== localZone" class="wide tracker-child-hint">{{ $tf('你这里是 {time}', { time: dayTime(instant) }) }}</p>
        <label><span>{{ $t('时长（分钟）') }}</span><input v-model="form.durationMinutes" type="number" min="1" max="1440" /></label>
        <label><span>{{ $t('状态') }}</span><DialogSelect v-model="form.status" :options="interviewStatusOptions" /></label>
        <label v-if="callingOff" class="wide"><span>{{ $t('没面成的原因') }}</span><DialogSelect v-model="reason" :options="reasonOptions" /></label>
        <label class="wide"><span>{{ $t('地点或链接') }}</span><input v-model="form.locationOrLink" maxlength="4096" :placeholder="$t('可以直接粘贴会议邀请')" /></label>
        <label class="wide"><span>{{ $t('面试官') }}</span><input v-model="form.interviewer" maxlength="240" /></label>
      </div>
      <p v-for="clash in clashes" :key="clash" class="interview-clash" role="status"><TriangleAlert :size="13" aria-hidden="true" />{{ clash }}</p>
      <label v-if="advanceFrom" class="tracker-check-field">
        <input v-model="advance" type="checkbox" />
        <span>{{ $tf('同时把状态从「{from}」改为「面试」', { from: STATUS_LABELS[advanceFrom] }) }}</span>
      </label>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions"><button class="secondary-button" type="button" @click="$emit('close')">{{ $t('取消') }}</button><button class="primary-button" :disabled="busy || instant === undefined">{{ $t(busy ? '正在保存…' : '保存') }}</button></div>
    </form>
  </div>
</template>
