<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import type { ApplicationNote, ApplicationRecord, ApplicationReferenceOptions, ApplicationStatus, ApplicationUpdateInput, InterviewRound, Reminder, SubmissionReceiptView, TrackerChildKind } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { useApplicationTrackerDetail } from "../tracker/use-application-tracker-detail";
import ApplicationDetailPanel from "./ApplicationDetailPanel.vue";
import InterviewEditorDialog from "./InterviewEditorDialog.vue";
import NoteEditorDialog from "./NoteEditorDialog.vue";
import ReminderEditorDialog from "./ReminderEditorDialog.vue";
import TrackerChildProposalDialog from "./TrackerChildProposalDialog.vue";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ application: ApplicationRecord; references: ApplicationReferenceOptions; busy?: boolean; error?: string | undefined; focusInterviewId?: string | undefined; loopsEnabled?: boolean }>();
const emit = defineEmits<{ close: []; update: [changes: ApplicationUpdateInput]; transition: [status: ApplicationStatus]; delete: []; openUrl: [url: string]; openAsset: [kind: "jd" | "resume", id: string]; childrenChanged: []; startLoop: [kind: "follow_up" | "briefing", interviews: InterviewRound[]]; prepareInterview: [] }>();
const tracker = useApplicationTrackerDetail();
const editor = ref<"interview" | "note" | "reminder">();
/** What the open editor was opened for; the panel may move on to another application. */
const editorOwner = shallowRef<{ applicationId: string; interviews: InterviewRound[] }>();
const interview = ref<InterviewRound>();
const note = ref<ApplicationNote>();
const reminder = ref<Reminder>();
const submissionReceipt = ref<SubmissionReceiptView>();
const calendarSupported = shallowRef(false);
const calendarBusyId = shallowRef<string>();
const calendarMessage = shallowRef<string>();
const nextRound = computed(() => Math.max(0, ...tracker.detail.value.interviews.map((item) => item.roundNumber)) + 1);

watch(() => props.application.id, (id) => {
  calendarMessage.value = undefined;
  submissionReceipt.value = undefined;
  void tracker.load(id);
  void desktopApi.agentTasks.submissionReceipt(id)
    .then((value) => { if (props.application.id === id) submissionReceipt.value = value; })
    .catch(() => { if (props.application.id === id) submissionReceipt.value = undefined; });
  void desktopApi.calendar.status().then((value) => {
    calendarSupported.value = value.supported;
  }).catch(() => { calendarSupported.value = false; });
}, { immediate: true });
// A status change or a refresh replaces the record: its history and children changed too.
watch(() => props.application, (next, previous) => {
  if (next.id === previous.id) void tracker.load(next.id);
});
function open(kind: typeof editor.value, value?: InterviewRound | ApplicationNote | Reminder): void {
  editor.value = kind;
  editorOwner.value = { applicationId: props.application.id, interviews: tracker.detail.value.interviews };
  interview.value = kind === "interview" ? value as InterviewRound | undefined : undefined;
  note.value = kind === "note" ? value as ApplicationNote | undefined : undefined;
  reminder.value = kind === "reminder" ? value as Reminder | undefined : undefined;
}
function closeEditor(): void { editor.value = undefined; }
useEscapeLayer(() => Boolean(editor.value), closeEditor, { dialog: true });
useEscapeLayer(() => Boolean(tracker.proposal.value), () => {
  if (!tracker.busy.value) tracker.proposal.value = undefined;
}, { dialog: true });
async function remove(kind: TrackerChildKind, id: string): Promise<void> { await tracker.reviewDelete(kind, id); }
async function reviewInterview(value: Parameters<typeof tracker.reviewInterview>[1]): Promise<void> {
  await tracker.reviewInterview(interview.value?.id, value, editorOwner.value?.applicationId);
}
async function reviewNote(value: Parameters<typeof tracker.reviewNote>[1]): Promise<void> {
  await tracker.reviewNote(note.value?.id, value, editorOwner.value?.applicationId);
}
async function reviewReminder(value: Parameters<typeof tracker.reviewReminder>[1]): Promise<void> {
  await tracker.reviewReminder(reminder.value?.id, value, editorOwner.value?.applicationId);
}
async function execute(): Promise<void> {
  await tracker.execute();
  // The editor waits hidden behind the confirmation, so going back or a refused save
  // returns to what was typed.
  if (!tracker.proposal.value) closeEditor();
  emit("childrenChanged");
}
async function syncInterview(value: InterviewRound): Promise<void> {
  const applicationId = props.application.id;
  calendarBusyId.value = value.id;
  calendarMessage.value = undefined;
  try {
    let result = await desktopApi.calendar.syncInterview({ applicationId, interviewId: value.id });
    if (result.outcome === "permission_required" && result.requiredAccess) {
      await desktopApi.calendar.requestAccess(result.requiredAccess);
      result = await desktopApi.calendar.syncInterview({ applicationId, interviewId: value.id });
    }
    if (props.application.id === applicationId) calendarMessage.value = result.message;
  } catch (cause) {
    if (props.application.id !== applicationId) return;
    calendarMessage.value = ipcErrorText(cause, "Tracker 操作失败");
  } finally { calendarBusyId.value = undefined; }
}
</script>

<template>
  <ApplicationDetailPanel :application="application" :references="references" :detail="tracker.detail.value" :detail-loading="tracker.loading.value" :submission-receipt="submissionReceipt" :focus-interview-id="focusInterviewId" :calendar-supported="calendarSupported" :calendar-busy-id="calendarBusyId" :calendar-message="calendarMessage" :loops-enabled="loopsEnabled" :busy="busy || tracker.busy.value" :error="error || tracker.error.value" @close="$emit('close')" @update="$emit('update', $event)" @transition="$emit('transition', $event)" @delete="$emit('delete')" @open-url="$emit('openUrl', $event)" @open-asset="(kind, id) => $emit('openAsset', kind, id)" @start-loop="$emit('startLoop', $event, tracker.detail.value.interviews)" @prepare-interview="$emit('prepareInterview')" @add-interview="open('interview')" @edit-interview="open('interview', $event)" @sync-interview="syncInterview" @add-note="open('note')" @edit-note="open('note', $event)" @add-reminder="open('reminder')" @edit-reminder="open('reminder', $event)" @remove-child="remove" />
  <Transition name="overlay-fade">
    <InterviewEditorDialog v-if="editor === 'interview'" v-show="!tracker.proposal.value" :interview="interview" :next-round="nextRound" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @review="reviewInterview" />
  </Transition>
  <Transition name="overlay-fade">
    <NoteEditorDialog v-if="editor === 'note'" v-show="!tracker.proposal.value" :note="note" :interviews="editorOwner?.interviews ?? []" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @review="reviewNote" />
  </Transition>
  <Transition name="overlay-fade">
    <ReminderEditorDialog v-if="editor === 'reminder'" v-show="!tracker.proposal.value" :reminder="reminder" :interviews="editorOwner?.interviews ?? []" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @review="reviewReminder" />
  </Transition>
  <Transition name="overlay-fade">
    <TrackerChildProposalDialog v-if="tracker.proposal.value" :proposal="tracker.proposal.value" :busy="tracker.busy.value" :error="tracker.error.value" @close="tracker.proposal.value = undefined" @confirm="execute" />
  </Transition>
</template>
