import type { DeadlineNotice } from "./deadline-reminders.js";
import { localDay, taskName } from "./deadlines.js";

/** What the system notification of an offer's last day or a task's deadline says. */
export function deadlineNoticeText(input: {
  notice: DeadlineNotice;
  /** `YYYY-MM-DD` of an offer, the instant of a task. */
  due: string;
  task?: { title: string } | undefined;
  application: { companyName?: unknown; roleName?: unknown } | undefined;
  now: number;
  language: "zh-CN" | "en-US";
}): { title: string; body: string } {
  const english = input.language === "en-US";
  const offer = input.notice.kind === "offer";
  const day = offer ? input.due : localDay(input.due);
  const about = [input.application?.companyName, input.application?.roleName]
    .filter((part) => typeof part === "string" && part.trim()).join(" · ");
  const days = Math.round((Date.parse(day) - Date.parse(localDay(input.now))) / 86_400_000);
  const date = new Date(`${day}T12:00:00`).toLocaleDateString(input.language, { month: "long", day: "numeric" });
  const near = days === 0 ? (english ? "today" : "今天") : days === 1 ? (english ? "tomorrow" : "明天") : date;
  const clock = offer ? "" : " " + new Date(input.due).toLocaleTimeString(input.language, english
    ? { hour: "numeric", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit", hour12: false });
  const name = input.task ? taskName(input.task) : "";
  const title = offer ? (english ? `Answer the offer by ${near}` : `${near}要答复 Offer`)
    : english ? `Due ${near}: ${name}` : `${near}截止：${name}`;
  return { title, body: [about, `${date}${clock}`].filter(Boolean).join("\n") };
}
