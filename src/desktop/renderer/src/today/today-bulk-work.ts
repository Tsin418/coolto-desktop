import type { ApplicationRecord } from "@desktop/types";
import type { OfferWrapUp } from "../../../../tracker/offer-wrap-up.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { jobName } from "./today-text";
import { restoreOffer, saveInterview, saveNote, saveOfferDecision, transition } from "./today-writes";
import type { TodayDone } from "./use-today-actions";

/** One click that saves several records. One that cannot be saved does not keep the others from it. */
export async function each<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<{ saved: T[]; failed: T[]; failure?: unknown }> {
  const saved: T[] = [];
  const failed: T[] = [];
  let failure: unknown;
  for (const item of items) {
    try { await work(item); saved.push(item); } catch (cause: unknown) { failed.push(item); failure ??= cause; }
  }
  return { saved, failed, ...failed.length ? { failure } : {} };
}

/** The last step first; what could not be taken back stays for the next 撤销. */
export function undoAll(steps: (() => Promise<unknown>)[]): () => Promise<void> {
  return async () => {
    let failure: unknown;
    for (let index = steps.length - 1; index >= 0; index -= 1) {
      try {
        await steps[index]!();
        steps.splice(index, 1);
      } catch (cause: unknown) { failure ??= cause; }
    }
    if (steps.length) {
      throw new Error(translateFormat("还有 {count} 项没有撤销，请再点一次撤销：{reason}", {
        count: steps.length, reason: ipcErrorText(failure, "没有保存，请重试"),
      }));
    }
  };
}

export async function acceptWork(offer: ApplicationRecord): Promise<TodayDone> {
  const before = await saveOfferDecision(offer.id, "accepted");
  return {
    text: translateFormat("已记为接受 {company} 的 Offer，记得回复对方", { company: offer.companyName }),
    undo: () => restoreOffer(offer.id, before, "accepted"),
  };
}

export async function wrapUpWork(
  offers: readonly ApplicationRecord[], interviews: OfferWrapUp["interviews"],
): Promise<TodayDone> {
  const steps: (() => Promise<unknown>)[] = [];
  let closed = 0;
  const declined = await each(offers, async (item) => {
    const before = await saveOfferDecision(item.id, "declined");
    steps.push(() => restoreOffer(item.id, before, "declined"));
  });
  const canceled = await each(interviews, async ({ interview }) => {
    closed += await saveInterview(interview, "canceled");
    steps.push(() => saveInterview(interview, interview.status));
  });
  const failed = [...declined.failed, ...canceled.failed.map((item) => item.application)];
  if (failed.length && !steps.length) throw declined.failure ?? canceled.failure;
  const text = failed.length ? translateFormat("已处理 {count} 项；这些没有改成：{names}。原因：{reason}", {
    count: steps.length, names: [...new Set(failed.map(jobName))].join(translate("、")),
    reason: ipcErrorText(declined.failure ?? canceled.failure, "没有保存，请重试"),
  }) : translate("已记下。记得告诉对方你的决定");
  return {
    text: closed ? `${text} ${translateFormat("面试提醒也关掉了 {count} 条。", { count: closed })}` : text,
    undo: undoAll(steps), ...failed.length ? { stays: true } : {},
  };
}

export async function followedUpWork(applications: readonly ApplicationRecord[]): Promise<TodayDone> {
  const steps: (() => Promise<unknown>)[] = [];
  const { saved, failed, failure } = await each(applications, async (item) => {
    const id = await saveNote(item.id, { interviewRoundId: null, noteType: "follow_up", content: translate("已跟进") });
    steps.push(async () => desktopApi.notes.executeProposal((await desktopApi.notes.prepareDelete(id)).id));
  });
  if (!saved.length) throw failure;
  return {
    text: failed.length ? translateFormat("已记下 {count} 个的跟进；这些没有记上：{names}", {
      count: saved.length, names: failed.map(jobName).join(translate("、")),
    }) : saved.length === 1 ? translateFormat("已记下跟进：{job}", { job: jobName(saved[0]!) })
      : translateFormat("已记下 {count} 个投递的跟进", { count: saved.length }),
    undo: undoAll(steps), ...failed.length ? { stays: true } : {},
  };
}

export async function giveUpWork(applications: readonly ApplicationRecord[]): Promise<TodayDone> {
  const steps: (() => Promise<unknown>)[] = [];
  const { saved, failed, failure } = await each(applications, async (item) => {
    await transition(item.id, "no_response");
    steps.push(() => transition(item.id, item.status, "no_response"));
  });
  if (!saved.length) throw failure;
  return {
    text: failed.length ? translateFormat("已把 {count} 个投递标为无回应，还有 {left} 个没有保存，请再试一次", {
        count: saved.length, left: failed.length,
      })
      : saved.length === 1 ? translateFormat("已标为无回应：{job}", { job: jobName(saved[0]!) })
        : translateFormat("已把 {count} 个投递标为无回应", { count: saved.length }),
    undo: undoAll(steps), ...failed.length ? { stays: true } : {},
  };
}
