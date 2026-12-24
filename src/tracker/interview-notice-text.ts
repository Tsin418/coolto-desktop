import { interviewTypeName } from "../calendar/interview-calendar-event.js";
import type { InterviewRound } from "./child-types.js";
import type { InterviewNotice } from "./interview-reminders.js";

type Language = "zh-CN" | "en-US";
/** Below this the minutes left say more than the clock. */
const SOON_MINUTES = 90;

/** What the system notification of an interview says: when, which company, which round. */
export function interviewNoticeText(input: {
  kind: InterviewNotice["kind"];
  interview: Pick<InterviewRound, "roundNumber" | "interviewType" | "scheduledAt">;
  application: { companyName?: unknown; roleName?: unknown } | undefined;
  now: number;
  language: Language;
}): { title: string; body: string } {
  const { interview, language, now } = input;
  const english = language === "en-US";
  const start = Date.parse(interview.scheduledAt ?? "");
  const about = [input.application?.companyName, input.application?.roleName]
    .filter((part) => typeof part === "string" && part.trim()).join(" · ");
  const round = (english ? `Round ${interview.roundNumber}` : `第 ${interview.roundNumber} 轮`) +
    ` · ${interviewTypeName(interview.interviewType, language)}`;
  if (input.kind === "result") {
    return {
      title: english ? "How did the interview go?" : "面试结束了，结果怎么样？",
      body: [about, round].filter(Boolean).join("\n"),
    };
  }
  const minutes = Math.round((start - now) / 60_000);
  const clock = new Date(start).toLocaleTimeString(language, english
    ? { hour: "numeric", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit", hour12: false });
  const date = new Date(start).toLocaleDateString(language, { month: "long", day: "numeric", weekday: "short" });
  const title = minutes <= 0 ? (english ? "Your interview has started" : "面试已经开始了")
    : minutes <= SOON_MINUTES
      ? (english ? `Interview in ${minutes} min` : `还有 ${minutes} 分钟面试`)
      : english ? `Interview ${dayWord(start, now, language)} at ${clock}` : `${dayWord(start, now, language)} ${clock} 面试`;
  return { title, body: [about, `${round} · ${date} ${clock}`].filter(Boolean).join("\n") };
}

function dayWord(start: number, now: number, language: Language): string {
  const days = Math.round((midnight(start) - midnight(now)) / 86_400_000);
  if (days === 0) return language === "en-US" ? "today" : "今天";
  if (days === 1) return language === "en-US" ? "tomorrow" : "明天";
  return new Date(start).toLocaleDateString(language, { month: "long", day: "numeric" });
}

function midnight(value: number): number {
  return new Date(value).setHours(0, 0, 0, 0);
}
