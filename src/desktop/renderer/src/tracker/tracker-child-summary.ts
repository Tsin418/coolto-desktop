import type { ApplicationNote, InterviewRound, Reminder, TrackerChildProposal } from "@desktop/types";
import { isIanaTimeZone, wallTimeOf } from "../../../../tracker/zoned-instant.js";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import {
  INTERVIEW_STATUS_LABELS,
  INTERVIEW_TYPE_LABELS,
  NOTE_TYPE_LABELS,
  REMINDER_STATUS_LABELS,
} from "./tracker-child-labels";

export interface SummaryRow { label: string; value: string; before?: string }

/** An interview's time on this computer's clock, plus the clock it was entered on if that differs. */
export function interviewTimeLabel(item: Pick<InterviewRound, "scheduledAt" | "timezone">): string {
  if (!item.scheduledAt) return translate("时间待定");
  const local = new Date(item.scheduledAt).toLocaleString(localeCode());
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!isIanaTimeZone(item.timezone) || item.timezone === here) return local;
  const there = wallTimeOf(item.scheduledAt, item.timezone);
  return there === wallTimeOf(item.scheduledAt, here)
    ? local : translateFormat("{time}（{timezone} {there}）",
      { time: local, timezone: item.timezone, there: there.replace("T", " ") });
}

/** What a confirmation is about to save or delete; of an update only what changes. */
export function childSummary(proposal: TrackerChildProposal): SummaryRow[] {
  const shown = proposal.next ?? proposal.current;
  if (!shown) return [];
  const rows = rowsOf(proposal, shown);
  if (proposal.mutation !== "update" || !proposal.current) {
    return rows.filter((row) => row.value);
  }
  const previous = rowsOf(proposal, proposal.current);
  const changed = rows.flatMap((row, index) => row.value === previous[index]!.value ? []
    : [{ ...row, value: row.value || "—", before: previous[index]!.value || "—" }]);
  return changed.length ? changed : [{ label: translate("改动"), value: translate("没有改动") }];
}

function rowsOf(proposal: TrackerChildProposal, record: object): SummaryRow[] {
  if (proposal.entityKind === "interview") {
    const item = record as InterviewRound;
    return [
      row("轮次", `${translateFormat("第 {round} 轮", { round: item.roundNumber })} · ${INTERVIEW_TYPE_LABELS[item.interviewType]}`),
      row("面试时间", interviewTimeLabel(item)),
      row("时长（分钟）", item.durationMinutes?.toString()),
      row("地点或链接", item.locationOrLink),
      row("面试官", item.interviewer),
      row("状态", INTERVIEW_STATUS_LABELS[item.status]),
    ];
  }
  if (proposal.entityKind === "note") {
    const item = record as ApplicationNote;
    return [row("类型", NOTE_TYPE_LABELS[item.noteType]), row("正文", item.content)];
  }
  const item = record as Reminder;
  return [
    row("提醒内容", item.title),
    row("提醒时间", new Date(item.remindAt).toLocaleString(localeCode())),
    row("状态", REMINDER_STATUS_LABELS[item.status]),
  ];
}

function row(label: string, value: string | null | undefined): SummaryRow {
  return { label: translate(label), value: value ?? "" };
}
