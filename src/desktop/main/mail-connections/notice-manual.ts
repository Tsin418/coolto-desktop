import { deadlineTitle, type NoticeLanguage } from "../../../inbox-signals/notice-deadline.js";
import type { NoticeReading, PartialNotice } from "../../../inbox-signals/notice-reading.js";
import type { SlotOffer } from "../../../inbox-signals/notice-slots.js";
import type { NoticeManualKind } from "../../shared/types/notices.js";

/** A refusal or a cancellation has no time to type. */
const NO_TIME = new Set(["rejected", "canceled", "confirmed"]);

/** What the user may type a time for; empty when nothing tells what the time would be of. */
export function manualKinds(reading: NoticeReading, companyNamed: boolean): NoticeManualKind[] {
  const { kind, subject } = reading.partial ?? {};
  if (!reading.partial || kind && NO_TIME.has(kind) || !kind && !subject && !companyNamed) return [];
  if (kind === "offer") return ["due"];
  if (kind === "assessment" || kind === "screening" || !kind && subject === "test") return ["due", "test"];
  return ["interview", "test", "due"];
}

/** The update for a time the user typed; everything else is what the notice says. */
export function typedUpdate(
  { kind, subject, evidence, interview }: PartialNotice, typed: { as: NoticeManualKind; at: string }, language: NoticeLanguage,
  offered?: SlotOffer | null,
): NonNullable<NoticeReading["update"]> {
  const evidenceQuotes = [evidence];
  if (typed.as === "booking") {
    // A test to book is another task than a talk to book.
    const test = kind === "assessment" || subject === "test";
    const title = language === "en" ? test ? "Pick a test time" : "Pick an interview time" : test ? "选笔试时间" : "选面试时间";
    const booking = { title, link: offered!.link!, ...offered!.due ? { dueAt: offered!.due.dueAt } : {} };
    return { change: "deadline_only", evidenceQuotes, booking };
  }
  if (typed.as === "due") {
    const told = { clause: evidence, sentence: evidence };
    const title = deadlineTitle(kind ?? "screening", told, language) ?? (language === "en" ? "Reply to the employer" : "回复对方");
    return { change: kind === "offer" ? "offer" : "screening", evidenceQuotes, deadline: { title, dueAt: typed.at, timeQuote: evidence } };
  }
  const type = typed.as === "test" ? "assessment" : interview.interviewType === "assessment" ? "other" : interview.interviewType!;
  return {
    change: kind === "changed" ? "interview_changed" : "interview_invited", evidenceQuotes,
    interview: { ...interview, interviewType: type, startsAt: typed.at },
  };
}
