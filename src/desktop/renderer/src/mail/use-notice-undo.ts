import { ref, shallowReadonly, shallowRef } from "vue";

import type { DesktopApi, NoticeChangedPart, NoticeSaveResult, NoticeUndoResult } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import type { TodayDone } from "../today/use-today-actions";
import { calendarFiles, forgetCalendarFile, hasCalendarFile, staleCalendarFile } from "../tracker/calendar-export";

/**
 * The way back from the latest saved notice. The dialog that saved it goes away, so it is kept here
 * and shown by the workspace once no notice dialog is open.
 */
type Api = Pick<DesktopApi, "mailboxes" | "calendar" | "tracker">;
export type UndoEnd = NoticeUndoResult["status"] | "failed";

const PARTS: Record<NoticeChangedPart, string> = {
  status: "投递状态", application: "投递信息", interview: "面试安排", reminder: "提醒", note: "笔记", job: "岗位描述",
  deleted: "",
};

const bar = shallowRef<TodayDone>();
const error = shallowRef<string>();
const dialogs = ref(0);
/** `at`, `files` and `linked`: what the calendars had right after the save. */
interface Saved { api: Api; undoId: string; foundId: string | undefined; at: string; files: string[]; linked: Promise<string[]> }
let saved: Saved | undefined;
let running: Promise<UndoEnd> | undefined;

function offer(api: Api, result: NoticeSaveResult, foundId?: string): void {
  error.value = undefined;
  saved = result.undoId ? {
    api, undoId: result.undoId, foundId, at: new Date().toISOString(), files: calendarFiles(),
    linked: linkedInterviews(api, result.applicationId),
  } : undefined;
  bar.value = result.undoId ? {
    text: translateFormat("已更新“{company} · {role}”", { company: result.companyName, role: result.roleName }),
    undo: async () => { await takeBack(); },
  } : undefined;
}

/** Two presses are one. */
function takeBack(): Promise<UndoEnd> {
  return running ??= run().finally(() => { running = undefined; });
}

async function run(): Promise<UndoEnd> {
  const last = saved;
  if (!last) return "gone";
  error.value = undefined;
  let result: NoticeUndoResult;
  try { result = await last.api.mailboxes.undoNotice(last.undoId, last.foundId); }
  catch (cause) {
    if (saved === last) error.value = ipcErrorText(cause, "没有撤销，请重试");
    return "failed";
  }
  const told = await outcome(last, result);
  // Another notice was saved meanwhile: its own way back stays on screen.
  if (saved !== last) return result.status;
  saved = undefined;
  bar.value = told;
  announce(told.text);
  return result.status;
}

async function outcome(last: Saved, result: NoticeUndoResult): Promise<TodayDone> {
  if (result.status === "gone") return { text: translate("这一步已经撤销过，或者不能再撤销了。") };
  if (result.status === "changed") {
    if (result.parts.includes("deleted")) return { text: translate("没有撤销：这条投递已经删掉了。"), stays: true };
    const parts = result.parts.map((part) => translate(PARTS[part])).join(translate("、"));
    return {
      text: translateFormat("没有撤销：保存之后{parts}又改过了。请到「投递与面试」里自己改。", { parts }),
      stays: true, next: result.applicationId,
    };
  }
  const hint = await calendarHint(last, result);
  return hint ? {
    text: translateFormat("已撤销。{hint}", { hint: translate(hint.text) }), stays: true,
    ...hint.open ? { next: result.applicationId } : {},
  } : { text: translate("已撤销") };
}

/** A calendar never hears of a change from here, so what it may still show is said. */
async function calendarHint(
  { api, at, files, linked: before }: Saved,
  { applicationId, removed, restored, revived }: Extract<NoticeUndoResult, { status: "undone" }>,
): Promise<{ text: string; open: boolean } | undefined> {
  if (!removed.length && !restored.length) return undefined;
  const [had, linked, written] = await Promise.all([
    before, linkedInterviews(api, applicationId), linkedInterviews(api, applicationId, at)]);
  const left = removed.filter((id) => linked.includes(id) || hasCalendarFile(id));
  if (left.length) {
    left.forEach(forgetCalendarFile);
    return { text: "日历里可能还留着刚才那场面试，请在日历应用里删掉它", open: false };
  }
  const detail = restored.some(hasCalendarFile)
    ? await api.tracker.detail(applicationId).catch(() => undefined) : undefined;
  // One the calendar was not told of since the save still stands there as it is now again.
  const old = restored.some((id) => written.includes(id)) || detail?.interviews.some((item) =>
    restored.includes(item.id) && staleCalendarFile(item) === "moved");
  const settled = (id: string) => files.includes(id) && !hasCalendarFile(id) || had.includes(id) && !linked.includes(id);
  if (!old && revived.some((id) => settled(id) || hasCalendarFile(id))) {
    return { text: "如果刚才已经从日历里删掉了这场面试，请打开这条投递重新加入日历", open: true };
  }
  return old || restored.some(settled)
    ? { text: "日历里可能还是撤销前的时间，请打开这条投递重新加入日历", open: true } : undefined;
}

const linkedInterviews = (api: Api, applicationId: string, since?: string): Promise<string[]> =>
  api.calendar.linkedInterviews(applicationId, since).catch(() => []);

export function useNoticeUndo() {
  return {
    bar: shallowReadonly(bar), error: shallowReadonly(error), dialogs: shallowReadonly(dialogs),
    offer, takeBack,
    /** While a notice dialog is open the bar waits; the result tells when it is closed. */
    hold(): () => void {
      dialogs.value += 1;
      return () => { dialogs.value -= 1; };
    },
    /** What an undo on its way comes to is still told. */
    dismiss(): void {
      if (running) return;
      if (error.value) error.value = undefined;
      else { bar.value = undefined; saved = undefined; }
    },
  };
}
