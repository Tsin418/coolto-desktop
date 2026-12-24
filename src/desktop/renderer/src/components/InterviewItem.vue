<script setup lang="ts">
import { Check, Copy, Pencil, Trash2, TriangleAlert, Video } from "@lucide/vue";
import { computed, ref } from "vue";

import type { InterviewRound } from "@desktop/types";
import { meetingAccess } from "../../../../tracker/meeting-link";
import { desktopApi } from "../lib/desktop-api";
import { useInterviewClashes } from "../tracker/interview-clash-warnings";
import { INTERVIEW_STATUS_LABELS, INTERVIEW_TYPE_LABELS } from "../tracker/tracker-child-labels";
import { interviewTimeLabel } from "../tracker/tracker-child-summary";
import InterviewCalendarMenu from "./InterviewCalendarMenu.vue";

const props = defineProps<{
  item: InterviewRound;
  busy?: boolean;
  focused?: boolean;
  calendarSupported?: boolean;
  calendarBusyId?: string | undefined;
}>();
defineEmits<{ edit: []; remove: []; sync: []; file: [action: "open" | "save"] }>();

const upcoming = computed(() => props.item.status === "scheduled");
const access = computed(() => upcoming.value ? meetingAccess(props.item.locationOrLink) : {});
const clashesOf = useInterviewClashes();
const clashes = computed(() => upcoming.value ? clashesOf(props.item) : []);
const place = computed(() => [props.item.interviewer, props.item.locationOrLink].filter(Boolean).join(" · "));
const copied = ref(false);

async function copyCode(): Promise<void> {
  try { await navigator.clipboard.writeText(access.value.code!); } catch { return; }
  copied.value = true;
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
      <div v-if="access.url || access.code" class="interview-access">
        <button v-if="access.url" type="button" @click="desktopApi.shell.openExternal(access.url)">
          <Video :size="13" aria-hidden="true" />{{ $t('进入会议') }}
        </button>
        <button v-if="access.code" type="button" @click="copyCode">
          <component :is="copied ? Check : Copy" :size="13" aria-hidden="true" />
          <span role="status">{{ copied ? $t('已复制') : $tf('复制会议号 {code}', { code: access.code }) }}</span>
        </button>
      </div>
    </div>
    <nav>
      <InterviewCalendarMenu v-if="item.scheduledAt && (calendarSupported || upcoming)"
        :system-calendar="calendarSupported" :file="upcoming" :busy="busy || Boolean(calendarBusyId)"
        :working="calendarBusyId === item.id" @sync="$emit('sync')"
        @open="$emit('file', 'open')" @save="$emit('file', 'save')" />
      <button type="button" :aria-label="$t('修改面试')" :title="$t('修改面试')" @click="$emit('edit')"><Pencil :size="14" /></button>
      <button type="button" :aria-label="$t('删除面试')" :title="$t('删除面试')" @click="$emit('remove')"><Trash2 :size="14" /></button>
    </nav>
  </article>
</template>
