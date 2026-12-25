/** Applications as a table with the headings the import knows, so the file can come back. */
import { calledOff } from "../called-off.js";
import type { ApplicationNote, InterviewRound } from "../child-types.js";
import { DELIVERY_METHOD_LABELS, type ApplicationDeliveryMethod } from "../delivery-method.js";
import type { ApplicationRecord, ApplicationStatus } from "../types.js";
import { SHEET_FIELDS, SHEET_HEADINGS, type SheetField } from "./columns.js";
import { dayText, minuteText } from "./dates.js";
import { toCsv } from "./delimited.js";

const STATUS_WORDS: Record<ApplicationStatus, readonly [string, string]> = {
  applied: ["已投递", "Applied"], screening: ["筛选沟通", "Screening"], interviewing: ["面试", "Interview"],
  offer: ["Offer", "Offer"], rejected: ["已拒绝", "Rejected"], no_response: ["无回应", "No response"],
};
const METHOD_WORDS: Record<ApplicationDeliveryMethod, string> = {
  form_fill: "Web form", platform_chat: "Chat on the job site", email_fill: "Email", referral: "Referral",
  headhunter: "Headhunter", offline: "In person", manual: "Not noted", other: "Other method",
};

/** A salary read from a table is in its notes, which are exported. */
const EXPORTED = SHEET_FIELDS.filter((field): field is Exclude<SheetField, "salary"> => field !== "salary");

export interface SheetExportSource {
  applications: readonly ApplicationRecord[];
  interviews: readonly InterviewRound[];
  notes: readonly ApplicationNote[];
  /** Where each saved job is, by its id. */
  places: ReadonlyMap<string, string>;
}

export function sheetExport(source: SheetExportSource, english: boolean, now = Date.now()): string {
  const word = ([zh, en]: readonly [string, string]) => english ? en : zh;
  const interviews = group(source.interviews);
  const notes = group(source.notes);
  const rows = source.applications.map((application) => {
    const written = (notes.get(application.id) ?? [])
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .flatMap((note) => note.content.split("\n"));
    const place = written.find((text) => text.startsWith("地点："));
    if (application.rejectionReason) written.push(`${english ? "Rejection reason: " : "拒绝原因："}${application.rejectionReason}`);
    const met = shownInterview((interviews.get(application.id) ?? [])
      .filter((round) => !calledOff(round, application.status, now)), now);
    const method = application.deliveryMethod;
    const values: Record<Exclude<SheetField, "salary">, string> = {
      company: application.companyName,
      role: application.roleName,
      appliedAt: application.appliedAt ? dayText(new Date(application.appliedAt)) : "",
      status: word(STATUS_WORDS[application.status]),
      channel: english ? METHOD_WORDS[method] : DELIVERY_METHOD_LABELS[method],
      link: application.targetUrl ?? "",
      location: place?.slice(3) ?? source.places.get(application.jdId ?? "") ?? "",
      contact: application.contact ?? "",
      referralCode: application.referralCode ?? "",
      interviewAt: met ? minuteText(new Date(met)) : "",
      note: written.filter((text) => text !== place).join("\n"),
    };
    return EXPORTED.map((field) => values[field]);
  });
  return toCsv([EXPORTED.map((field) => word(SHEET_HEADINGS[field])), ...rows]);
}

/** The next interview; after the last one, that one. */
function shownInterview(rounds: readonly InterviewRound[], now: number): string | undefined {
  const times = rounds.filter((round) => round.status !== "canceled" && round.scheduledAt)
    .map((round) => round.scheduledAt!).sort((left, right) => Date.parse(left) - Date.parse(right));
  return times.find((time) => Date.parse(time) >= now) ?? times.at(-1);
}

function group<T extends { applicationId: string }>(items: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const list = grouped.get(item.applicationId);
    if (list) list.push(item);
    else grouped.set(item.applicationId, [item]);
  }
  return grouped;
}
