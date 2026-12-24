import { ref } from "vue";

import type {
  ApplicationNote,
  ApplicationTrackerDetail,
  InterviewInput,
  InterviewRound,
  NoteInput,
  Reminder,
  ReminderInput,
  TrackerChildKind,
  TrackerChildProposal,
} from "@desktop/types";
import { announceSaved } from "../lib/announce-saved";
import { desktopApi } from "../lib/desktop-api";
import { translate, translateFormat } from "../i18n/locale";
import { ipcErrorText } from "../app/ipc-error-text";
import { cancelNote, type CancelReason } from "./cancel-reasons";

export function useApplicationTrackerDetail() {
  const detail = ref<ApplicationTrackerDetail>(emptyDetail());
  const loading = ref(false);
  const busy = ref(false);
  const error = ref<string>();
  const proposal = ref<TrackerChildProposal>();
  /** What the last saved change did to the user's reminders. */
  const notice = ref<string>();
  /** Why an interview was called off, to be written down once that is saved. */
  let reason: { proposalId: string; applicationId: string; note: NoteInput } | undefined;
  let applicationId: string | undefined;
  let loadVersion = 0;

  async function load(id: string): Promise<void> {
    const version = ++loadVersion;
    // Another application's children must never stay listed (and editable) under this one.
    // A reload of the same one keeps its rows on screen instead of the loading text.
    if (id !== applicationId) {
      detail.value = emptyDetail();
      loading.value = true;
      notice.value = undefined;
    }
    applicationId = id;
    error.value = undefined;
    try {
      const value = await desktopApi.tracker.detail(id);
      if (version === loadVersion) detail.value = value;
    } catch (cause) {
      if (version === loadVersion) error.value = ipcErrorText(cause, "读取投递日程失败");
    } finally {
      if (version === loadVersion) loading.value = false;
    }
  }

  // `owner` is the application the editor was opened for: the one on screen may have
  // changed since, and the text must not be filed under it. True once it is saved.
  function saveInterview(
    shown: InterviewRound | undefined, value: InterviewInput, owner = applicationId, advance = false,
    calledOff?: CancelReason,
  ) {
    return save(shown, async () => {
      const next = shown
        ? await desktopApi.interviews.prepareUpdate({ id: shown.id, value })
        : await desktopApi.interviews.prepareCreate({
          applicationId: required(owner), value, ...advance ? { advance } : {},
        });
      reason = shown && calledOff
        ? { proposalId: next.id, applicationId: next.applicationId, note: cancelNote(shown.id, calledOff) } : undefined;
      return next;
    });
  }

  function saveNote(shown: ApplicationNote | undefined, value: NoteInput, owner = applicationId) {
    return save(shown, () => shown
      ? desktopApi.notes.prepareUpdate({ id: shown.id, value })
      : desktopApi.notes.prepareCreate({ applicationId: required(owner), value }));
  }

  async function saveReminder(
    shown: Reminder | undefined, value: ReminderInput, owner = applicationId,
  ) {
    if (value.status === "scheduled") await requestNotificationPermission();
    return save(shown, () => shown
      ? desktopApi.reminders.prepareUpdate({ id: shown.id, value })
      : desktopApi.reminders.prepareCreate({ applicationId: required(owner), value }));
  }

  async function reviewDelete(kind: TrackerChildKind, id: string): Promise<void> {
    await run(async () => { proposal.value = await childApi(kind).prepareDelete(id); });
  }

  async function execute(): Promise<void> {
    const current = proposal.value;
    if (current) await run(() => write(current));
  }

  /**
   * The save button of a form the user filled in is the confirmation. It is asked again only
   * when the stored record is no longer the one the form was opened with.
   */
  async function save(
    shown: { updatedAt: string } | undefined, prepare: () => Promise<TrackerChildProposal>,
  ): Promise<boolean> {
    let saved = false;
    await run(async () => {
      const next = await prepare();
      if (shown && next.current && next.current.updatedAt !== shown.updatedAt) proposal.value = next;
      else { await write(next); saved = true; }
    });
    return saved;
  }

  async function write(value: TrackerChildProposal): Promise<void> {
    notice.value = undefined;
    await childApi(value.entityKind).executeProposal(value.id);
    proposal.value = undefined;
    notice.value = reminderNotice(value);
    if (reason?.proposalId === value.id) {
      const { applicationId: owner, note } = reason;
      reason = undefined;
      // The interview is saved by now; a reason that is not must not look like nothing was.
      try {
        await desktopApi.notes.executeProposal((await desktopApi.notes.prepareCreate({ applicationId: owner, value: note })).id);
      } catch { notice.value = [notice.value, translate("面试已取消，但原因没有记上，可以在「记录」里补一条笔记。")].filter(Boolean).join(" "); }
    }
    await load(required(applicationId));
    announceSaved(value.mutation);
  }

  async function run(task: () => Promise<void>): Promise<void> {
    busy.value = true;
    error.value = undefined;
    try { await task(); } catch (cause) { error.value = ipcErrorText(cause, "「投递与面试」操作失败"); }
    finally { busy.value = false; }
  }

  function required(id: string | undefined): string {
    if (!id) throw new Error(translate("当前投递记录不存在"));
    return id;
  }

  return {
    busy, detail, error, execute, load, loading, notice, proposal,
    reviewDelete, saveInterview, saveNote, saveReminder,
  };
}

/** Said where the interview is, so that nobody wonders why a reminder moved. */
function reminderNotice({ reminders }: TrackerChildProposal): string | undefined {
  if (!reminders) return undefined;
  return [
    ...reminders.moved ? [translateFormat("你给这场面试设的 {count} 条提醒也跟着改了时间。", { count: reminders.moved })] : [],
    ...reminders.closed ? [translateFormat("这场面试的 {count} 条提醒已关掉。", { count: reminders.closed })] : [],
  ].join(" ");
}

async function requestNotificationPermission(): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission().catch(() => "denied");
}

function childApi(kind: TrackerChildKind) {
  return kind === "interview" ? desktopApi.interviews
    : kind === "note" ? desktopApi.notes : desktopApi.reminders;
}

function emptyDetail(): ApplicationTrackerDetail {
  return { statusEvents: [], interviews: [], notes: [], reminders: [] };
}
