<script setup lang="ts">
import { Bell, BellOff, Check, ClipboardCheck, Copy, ExternalLink, MessageSquareReply, Pencil, Trash2, TriangleAlert, Video } from "@lucide/vue";
import { computed, ref } from "vue";

import type { InterviewRound } from "@desktop/types";
import { meetingAccess } from "../../../../tracker/meeting-link";
import { resolveInstant } from "../../../../tracker/zoned-instant";
import { desktopApi } from "../lib/desktop-api";
import { openReply } from "../reply/open-reply";
import InterviewOutcomeButtons from "../today/InterviewOutcomeButtons.vue";
import { useInterviewClashes } from "../tracker/interview-clash-warnings";
import { useInterviewOutcomes } from "../tracker/interview-outcomes";
import { useInterviewReminderSwitch } from "../tracker/interview-reminder-switch";
import { INTERVIEW_STATUS_LABELS, INTERVIEW_TYPE_LABELS, linksToMeeting } from "../tracker/tracker-child-labels";
import { interviewTimeLabel } from "../tracker/tracker-child-summary";
import { trackerNow } from "../tracker/tracker-clock";
import CalendarStaleHint from "./CalendarStaleHint.vue";
import InterviewCalendarMenu from "./InterviewCalendarMenu.vue";

const props = defineProps<{
  item: InterviewRound;
  busy?: boolean;
  /** The employer said no: it neither takes the hour of others nor is reminded of. */
  closed?: boolean;
  focused?: boolean;
  calendarSupported?: boolean;
  calendarBusyId?: string | undefined;
}>();
defineEmits<{ edit: []; remove: []; sync: []; file: [action: "open" | "save"] }>();

const upcoming = computed(() => props.item.status === "scheduled");
const access = computed(() => upcoming.value ? meetingAccess(props.item.locationOrLink) : {});
const clashesOf = useInterviewClashes();
const reminder = useInterviewReminderSwitch();
const outcomes = useInterviewOutcomes();
/** The result can be written down before the time, on asking: a talk may have been moved forward. */
const early = ref(false);
const asked = computed(() => Boolean(outcomes?.asks(props.item)));
const silent = computed(() => reminder.muted.value.has(props.item.id));
/** Often left as 已安排 after it took place; two interviews in the past no longer clash. */
const over = computed(() => props.item.scheduledAt !== null
  && resolveInstant(props.item.scheduledAt, props.item.timezone) + (props.item.durationMinutes ?? 60) * 60_000 < trackerNow.value);
const clashes = computed(() => upcoming.value && !over.value && !props.closed ? clashesOf(props.item) : []);
const place = computed(() => [props.item.interviewer, props.item.locationOrLink].filter(Boolean).join(" · "));
const copiedCode = ref<string>();
const copied = computed(() => copiedCode.value !== undefined && copiedCode.value === access.value.code);

async function copyCode(): Promise<void> {
  const { code } = access.value;
  try { await navigator.clipboard.writeText(code!); } catch { return; }
  copiedCode.value = code;
}
</script>

<template>
  <article class="tracker-child-item" :class="{ selected: focused }" :aria-current="focused ? 'true' : undefined">
    <div>
      <strong>{{ $tf('第 {round} 轮', { round: item.roundNumber }) }} · {{ INTERVIEW_TYPE_LABELS[item.interviewType] }}</strong>
      <span>{{ upcoming ? '' : `${INTERVIEW_STATUS_LABELS[item.status]} · ` }}{{ interviewTimeLabel(item) }}</span>
      <small v-if="place">{{ place }}</small>
      <p v-for="clash in clashes" :key="clash" class="interview-clash">
        <TriangleAlert :size="12" aria-hidden="true" />{{ clash }}
      </p>
      <p v-if="reminder.failure.value" class="interview-clash" role="alert">{{ $t(reminder.failure.value) }}</p>
      <CalendarStaleHint :item="item" @again="$emit('file', 'open')" />
      <div v-if="outcomes && (asked || early && upcoming)" class="interview-outcome" role="group" :aria-label="$t('这场面试结果如何')">
        <InterviewOutcomeButtons :busy="busy || outcomes.busy.value.has(item.id)" :early="!asked"
          @finish="outcomes.finish(item, $event)" @missed="outcomes.missed(item, $event)" />
      </div>
      <div v-if="access.url || access.code" class="interview-access">
        <button v-if="access.url" type="button" @click="desktopApi.shell.openExternal(access.url)">
          <component :is="linksToMeeting(item.interviewType) ? Video : ExternalLink" :size="13" aria-hidden="true" />
          {{ linksToMeeting(item.interviewType) ? $t('进入会议') : $t('打开链接') }}
        </button>
        <button v-if="access.code" type="button" @click="copyCode">
          <component :is="copied ? Check : Copy" :size="13" aria-hidden="true" />
          <span role="status">{{ copied ? $t('已复制') : $tf('复制会议号 {code}', { code: access.code }) }}</span>
        </button>
      </div>
    </div>
    <nav>
      <button v-if="outcomes && upcoming && !over && outcomes.early(item)" type="button" data-testid="interview-early-result" :aria-pressed="early"
        :aria-label="$t('提前记结果')" :title="$t('提前记结果')" @click="early = !early"><ClipboardCheck :size="14" aria-hidden="true" /></button>
      <button v-if="upcoming && item.scheduledAt && !over && !closed" type="button" data-testid="interview-reminder"
        :disabled="busy || reminder.saving.value" :aria-pressed="!silent" :aria-label="$t('面试前提醒我')"
        :title="$t(silent ? '提醒已关，点一下打开' : '面试前 1 天和 1 小时提醒，点一下关掉')"
        @click="reminder.toggle(item.id)"><component :is="silent ? BellOff : Bell" :size="14" aria-hidden="true" /></button>
      <button v-if="item.status !== 'canceled'" type="button" :aria-label="$t('写回复')" :title="$t('写回复')" data-testid="interview-reply"
        @click="openReply({ applicationId: item.applicationId, interviewId: item.id })"><MessageSquareReply :size="14" /></button>
      <InterviewCalendarMenu v-if="item.scheduledAt && (calendarSupported || upcoming)"
        :system-calendar="calendarSupported" :file="upcoming" :busy="busy || Boolean(calendarBusyId)"
        :working="calendarBusyId === item.id" @sync="$emit('sync')"
        @open="$emit('file', 'open')" @save="$emit('file', 'save')" />
      <button type="button" :aria-label="$t('修改面试')" :title="$t('修改面试')" @click="$emit('edit')"><Pencil :size="14" /></button>
      <button type="button" :aria-label="$t('删除面试')" :title="$t('删除面试')" @click="$emit('remove')"><Trash2 :size="14" /></button>
    </nav>
  </article>
</template>
