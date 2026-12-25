import { ref, shallowReadonly, shallowRef } from "vue";

import type { DesktopApi, NoticeChangedPart, NoticeSaveResult, NoticeUndoResult } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import type { TodayDone } from "../today/use-today-actions";
import { forgetCalendarFile, hasCalendarFile, staleCalendarFile } from "../tracker/calendar-export";

/**
 * The way back from the latest saved notice. The dialog that saved it goes away, so it is kept here
 * and shown by the workspace once no notice dialog is open.
 */
type Api = Pick<DesktopApi, "mailConnections" | "mailboxes" | "calendar" | "tracker">;
export type UndoEnd = NoticeUndoResult["status"] | "failed";

const PARTS: Record<NoticeChangedPart, string> = {
  status: "投递状态", application: "投递信息", interview: "面试安排", reminder: "提醒", note: "笔记", job: "岗位描述",
  deleted: "",
};

const bar = shallowRef<TodayDone>();
const error = shallowRef<string>();
const dialogs = ref(0);
let saved: { api: Api; undoId: string; foundId: string | undefined } | undefined;
let running: Promise<UndoEnd> | undefined;

function offer(api: Api, result: NoticeSaveResult, foundId?: string): void {
  error.value = undefined;
  saved = result.undoId ? { api, undoId: result.undoId, foundId } : undefined;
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
  try { result = await last.api.mailConnections.undoNotice(last.undoId); }
  catch (cause) {
    error.value = ipcErrorText(cause, "没有撤销，请重试");
    return "failed";
  }
  // Another notice was saved meanwhile: its own way back stays on screen.
  if (saved !== last) return result.status;
  saved = undefined;
  if (result.status === "undone") {
    if (last.foundId) await last.api.mailboxes.restore(last.foundId).catch(() => undefined);
    const hint = await calendarHint(last.api, result);
    bar.value = {
      text: hint ? `${translate("已撤销")}。${translate(hint.text)}` : translate("已撤销"),
      ...hint ? { stays: true } : {}, ...hint?.open ? { next: result.applicationId } : {},
    };
  } else if (result.status === "changed") {
    const gone = result.parts.includes("deleted");
    const parts = result.parts.map((part) => translate(PARTS[part])).join(translate("、"));
    bar.value = gone ? { text: translate("没有撤销：这条投递已经删掉了。"), stays: true } : {
      text: translateFormat("没有撤销：保存之后{parts}又改过了。请到「投递与面试」里自己改。", { parts }),
      stays: true, next: result.applicationId,
    };
  } else bar.value = { text: translate("这一步已经撤销过，或者不能再撤销了。") };
  announce(bar.value.text);
  return result.status;
}

/** A calendar never hears of a change from here, so what it may still show is said. */
async function calendarHint(
  api: Api, { applicationId, removed, restored, revived }: Extract<NoticeUndoResult, { status: "undone" }>,
): Promise<{ text: string; open: boolean } | undefined> {
  if (!removed.length && !restored.length) return undefined;
  const linked = await api.calendar.linkedInterviews(applicationId).catch((): string[] => []);
  const left = removed.filter((id) => linked.includes(id) || hasCalendarFile(id));
  if (left.length) {
    left.forEach(forgetCalendarFile);
    return { text: "日历里可能还留着刚才那场面试，请在日历应用里删掉它", open: false };
  }
  const detail = restored.some(hasCalendarFile)
    ? await api.tracker.detail(applicationId).catch(() => undefined) : undefined;
  const old = restored.some((id) => linked.includes(id)) || detail?.interviews.some((item) =>
    restored.includes(item.id) && staleCalendarFile(item) === "moved");
  if (old) return { text: "日历里可能还是撤销前的时间，请打开这条投递重新加入日历", open: true };
  return revived.some(hasCalendarFile)
    ? { text: "如果刚才已经从日历里删掉了这场面试，请打开这条投递重新加入日历", open: true } : undefined;
}

export function useNoticeUndo() {
  return {
    bar: shallowReadonly(bar), error: shallowReadonly(error), dialogs: shallowReadonly(dialogs),
    offer, takeBack,
    /** While a notice dialog is open the bar waits; the result tells when it is closed. */
    hold(): () => void {
      dialogs.value += 1;
      return () => { dialogs.value -= 1; };
    },
    dismiss(): void {
      if (error.value) error.value = undefined;
      else { bar.value = undefined; saved = undefined; }
    },
  };
}
