<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import type { ApplicationNote, ApplicationRecord, ApplicationReferenceOptions, ApplicationStatus, ApplicationUpdateInput, InterviewInput, InterviewRound, NoteInput, Reminder, ReminderInput, SubmissionReceiptView, TrackerChildKind } from "@desktop/types";
import { interviewAdvances } from "../../../../tracker/application-status";
import { ipcErrorText } from "../app/ipc-error-text";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { forgetCalendarFile, hasCalendarFile, rememberCalendarFile } from "../tracker/calendar-export";
import { linkedCalendarInterviews, releaseCalendarEvents } from "../tracker/calendar-release";
import type { CancelReason } from "../tracker/cancel-reasons";
import { provideInterviewOutcomes } from "../tracker/interview-outcomes";
import { useApplicationTrackerDetail } from "../tracker/use-application-tracker-detail";
import ApplicationDetailPanel from "./ApplicationDetailPanel.vue";
import InterviewEditorDialog from "./InterviewEditorDialog.vue";
import NoteEditorDialog from "./NoteEditorDialog.vue";
import ReminderEditorDialog from "./ReminderEditorDialog.vue";
import TrackerChildProposalDialog from "./TrackerChildProposalDialog.vue";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ application: ApplicationRecord; references: ApplicationReferenceOptions; busy?: boolean; error?: string | undefined; focusInterviewId?: string | undefined }>();
const emit = defineEmits<{ close: []; update: [changes: ApplicationUpdateInput]; transition: [status: ApplicationStatus]; delete: []; openUrl: [url: string]; openAsset: [kind: "jd" | "resume", id: string]; childrenChanged: []; prepareInterview: []; correctStatus: []; referencesChanged: []; editOffer: [] }>();
const tracker = useApplicationTrackerDetail();
const editor = ref<"interview" | "note" | "reminder">();
/** What the open editor was opened for; the panel may move on to another application. */
const editorOwner = shallowRef<{ applicationId: string; interviews: InterviewRound[]; subject: string }>();
const interview = ref<InterviewRound>();
const note = ref<ApplicationNote>();
const reminder = ref<Reminder>();
const submissionReceipt = ref<SubmissionReceiptView>();
const calendarSupported = shallowRef(false);
const calendarBusyId = shallowRef<string>();
const calendarMessage = shallowRef<string>();
/** Interviews of this application with an event in the system calendar; read before a delete. */
const linkedInterviews = shallowRef<string[]>([]);
const subject = computed(() => `${props.application.companyName} · ${props.application.roleName}`);
/** A new interview says the application got that far; one save records both. */
const advanceFrom = computed(() => !interview.value && editorOwner.value?.applicationId === props.application.id
  && interviewAdvances(props.application.status) ? props.application.status : undefined);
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
  editorOwner.value = { applicationId: props.application.id, interviews: tracker.detail.value.interviews, subject: subject.value };
  interview.value = kind === "interview" ? value as InterviewRound | undefined : undefined;
  note.value = kind === "note" ? value as ApplicationNote | undefined : undefined;
  reminder.value = kind === "reminder" ? value as Reminder | undefined : undefined;
}
function closeEditor(): void { editor.value = undefined; }
useEscapeLayer(() => Boolean(editor.value), closeEditor, { dialog: true });
useEscapeLayer(() => Boolean(tracker.proposal.value), () => {
  if (!tracker.busy.value) tracker.proposal.value = undefined;
}, { dialog: true });
async function remove(kind: TrackerChildKind, id: string): Promise<void> {
  editorOwner.value = undefined;
  linkedInterviews.value = kind === "interview"
    ? await linkedCalendarInterviews(props.application.id) : [];
  await tracker.reviewDelete(kind, id);
}
async function saved(done: Promise<boolean>): Promise<void> {
  if (!await done) return;
  closeEditor();
  emit("childrenChanged");
}
function saveInterview(value: InterviewInput, advance: boolean, reason?: CancelReason): Promise<void> {
  return saved(tracker.saveInterview(interview.value, value, editorOwner.value?.applicationId, advance, reason));
}
provideInterviewOutcomes({
  application: (id) => id === props.application.id ? props.application : undefined,
  shown: () => props.application.id, interviews: () => tracker.detail.value.interviews,
  reload: async () => { await tracker.load(props.application.id); emit("childrenChanged"); },
  next: () => open("interview"),
});
function saveNote(value: NoteInput): Promise<void> {
  return saved(tracker.saveNote(note.value, value, editorOwner.value?.applicationId));
}
function saveReminder(value: ReminderInput): Promise<void> {
  return saved(tracker.saveReminder(reminder.value, value, editorOwner.value?.applicationId));
}
async function execute(removeEvents = true): Promise<void> {
  const deleted = tracker.proposal.value?.mutation === "delete" ? tracker.proposal.value : undefined;
  const linked = Boolean(deleted?.current && linkedInterviews.value.includes(deleted.current.id));
  await tracker.execute();
  // The editor waits hidden behind the question, so going back or a refused save
  // returns to what was typed.
  if (!tracker.proposal.value) {
    closeEditor();
    const gone = deleted?.current?.id;
    if (gone && hasCalendarFile(gone)) {
      forgetCalendarFile(gone);
      calendarMessage.value = "加到日历应用里的这场面试，需要在那边手动删掉。";
    }
    if (deleted && linked) {
      calendarMessage.value = await releaseCalendarEvents(deleted.applicationId, removeEvents);
    }
  }
  emit("childrenChanged");
}
async function calendarFile(action: "open" | "save", value: InterviewRound): Promise<void> {
  const input = { applicationId: props.application.id, interviewId: value.id };
  await calendarAction(value.id, async () => {
    if (action === "open") {
      await desktopApi.calendar.openInterviewFile(input);
      rememberCalendarFile(value);
      return "已交给默认的日历应用；请在那里保存。改期后再次打开可更新，部分日历会另存一份。";
    }
    const { outcome } = await desktopApi.calendar.saveInterviewFile(input);
    if (outcome !== "saved") return undefined;
    rememberCalendarFile(value);
    return "日历文件已保存。";
  });
}
async function syncInterview(value: InterviewRound): Promise<void> {
  const input = { applicationId: props.application.id, interviewId: value.id };
  await calendarAction(value.id, async () => {
    let result = await desktopApi.calendar.syncInterview(input);
    if (result.outcome === "permission_required" && result.requiredAccess) {
      await desktopApi.calendar.requestAccess(result.requiredAccess);
      result = await desktopApi.calendar.syncInterview(input);
    }
    return result.message;
  });
}
async function calendarAction(interviewId: string, action: () => Promise<string | undefined>): Promise<void> {
  const applicationId = props.application.id;
  calendarBusyId.value = interviewId;
  calendarMessage.value = undefined;
  try {
    const message = await action();
    if (props.application.id === applicationId) calendarMessage.value = message;
  } catch (cause) {
    if (props.application.id !== applicationId) return;
    calendarMessage.value = ipcErrorText(cause, "「投递与面试」操作失败");
  } finally { calendarBusyId.value = undefined; }
}
</script>

<template>
  <ApplicationDetailPanel :application="application" :references="references" :detail="tracker.detail.value" :detail-loading="tracker.loading.value" :submission-receipt="submissionReceipt" :focus-interview-id="focusInterviewId" :calendar-supported="calendarSupported" :calendar-busy-id="calendarBusyId" :calendar-message="calendarMessage" :schedule-notice="tracker.notice.value" :busy="busy || tracker.busy.value" :error="error || tracker.error.value" @close="$emit('close')" @update="$emit('update', $event)" @transition="$emit('transition', $event)" @delete="$emit('delete')" @open-url="$emit('openUrl', $event)" @open-asset="(kind, id) => $emit('openAsset', kind, id)" @prepare-interview="$emit('prepareInterview')" @correct-status="$emit('correctStatus')" @references-changed="$emit('referencesChanged')" @edit-offer="$emit('editOffer')" @add-interview="open('interview')" @edit-interview="open('interview', $event)" @sync-interview="syncInterview" @calendar-file="calendarFile" @add-note="open('note')" @edit-note="open('note', $event)" @add-reminder="open('reminder')" @edit-reminder="open('reminder', $event)" @remove-child="remove" />
  <Transition name="overlay-fade">
    <InterviewEditorDialog v-if="editor === 'interview'" v-show="!tracker.proposal.value" :interview="interview" :subject="editorOwner?.subject" :application-id="editorOwner?.applicationId" :next-round="nextRound" :advance-from="advanceFrom" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @save="saveInterview" />
  </Transition>
  <Transition name="overlay-fade">
    <NoteEditorDialog v-if="editor === 'note'" v-show="!tracker.proposal.value" :note="note" :subject="editorOwner?.subject" :interviews="editorOwner?.interviews ?? []" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @save="saveNote" />
  </Transition>
  <Transition name="overlay-fade">
    <ReminderEditorDialog v-if="editor === 'reminder'" v-show="!tracker.proposal.value" :reminder="reminder" :subject="editorOwner?.subject" :interviews="editorOwner?.interviews ?? []" :busy="tracker.busy.value" :error="tracker.error.value" @close="closeEditor" @save="saveReminder" />
  </Transition>
  <Transition name="overlay-fade">
    <TrackerChildProposalDialog v-if="tracker.proposal.value" :proposal="tracker.proposal.value" :subject="editorOwner?.subject ?? subject" :linked-event="linkedInterviews.includes(tracker.proposal.value.current?.id ?? '')" :busy="tracker.busy.value" :error="tracker.error.value" @close="tracker.proposal.value = undefined" @confirm="execute" />
  </Transition>
</template>
