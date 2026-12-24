/** What each row of a table would become, and what the user should look at before it is saved. */
import { sameJobName } from "../../jd/duplicates.js";
import type { InterviewType } from "../child-types.js";
import type { ApplicationDeliveryMethod } from "../delivery-method.js";
import type { ApplicationStatus } from "../types.js";
import { SHEET_FIELDS, type SheetColumn, type SheetField } from "./columns.js";
import { dayText, momentDate, parseSheetMoment } from "./dates.js";
import { unguardCell } from "./delimited.js";
import { interviewKind, sheetMethod, sheetStatus } from "./words.js";

export type SheetProblem =
  | "missing_company" | "missing_role" | "not_applied" | "duplicate_saved" | "duplicate_in_table"
  | "unknown_status" | "guessed_year" | "bad_date" | "bad_interview" | "interview_without_time";

/** Rows with one of these are left unticked; the first three cannot be saved at all. */
const LEFT_OUT: readonly SheetProblem[] = ["missing_company", "missing_role", "duplicate_saved", "duplicate_in_table", "not_applied"];

export interface SheetRecord {
  companyName: string;
  roleName: string;
  appliedAt: string | null;
  status: ApplicationStatus;
  deliveryMethod: ApplicationDeliveryMethod;
  targetUrl: string | null;
  contact: string | null;
  referralCode: string | null;
  interview: { at: string; type: InterviewType; round: number } | null;
  note: string;
}

export interface PlannedRow {
  record: SheetRecord;
  problems: SheetProblem[];
  savable: boolean;
  chosen: boolean;
}

export interface KnownApplication { companyName: string; roleName: string }

/** Words a person writes for "nothing here". */
const EMPTY = /^(-+|—+|\/|无|暂无|n\/a|none)$/iu;

export function planRows(
  rows: readonly (readonly string[])[], columns: readonly SheetColumn[],
  existing: readonly KnownApplication[], now = new Date(),
): PlannedRow[] {
  const named = (value: KnownApplication) => ({ title: value.roleName, company: value.companyName });
  const byRole = new Map<string, KnownApplication[]>();
  const roleKey = (role: string) => role.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
  for (const item of existing) byRole.set(roleKey(item.roleName), [...byRole.get(roleKey(item.roleName)) ?? [], item]);
  const seen = new Set<string>();
  return rows.map((cells) => {
    const { record, problems } = planRow(cellsByField(cells, columns), now);
    const { companyName, roleName, appliedAt } = record;
    if (companyName && roleName) {
      if (byRole.get(roleKey(roleName))?.some((item) => sameJobName(named(item), named(record)))) problems.push("duplicate_saved");
      // The same job on another day is a second application, not a repeated row.
      const key = `${roleKey(companyName)}\n${roleKey(roleName)}\n${appliedAt ? dayText(new Date(appliedAt)) : ""}`;
      if (seen.has(key)) problems.push("duplicate_in_table");
      seen.add(key);
    }
    return {
      record, problems,
      savable: Boolean(companyName && roleName),
      chosen: !problems.some((problem) => LEFT_OUT.includes(problem)),
    };
  });
}

function cellsByField(cells: readonly string[], columns: readonly SheetColumn[]): Record<SheetField, string> {
  const values = Object.fromEntries(SHEET_FIELDS.map((field) => [field, ""])) as Record<SheetField, string>;
  columns.forEach((field, at) => {
    const value = unguardCell(cells[at]?.trim() ?? "");
    if (!field || !value || EMPTY.test(value)) return;
    values[field] = values[field] ? `${values[field]}\n${value}` : value;
  });
  return values;
}

function planRow(cells: Record<SheetField, string>, now: Date): { record: SheetRecord; problems: SheetProblem[] } {
  const problems: SheetProblem[] = [];
  const line = (value: string, most = 200) => cut(value.replace(/\s+/gu, " ").trim(), most);
  const companyName = line(cells.company);
  const roleName = line(cells.role);
  if (!companyName) problems.push("missing_company");
  if (!roleName) problems.push("missing_role");
  const kept: string[] = [];
  if (cells.location) kept.push(`地点：${line(cells.location)}`);

  const applied = parseSheetMoment(cells.appliedAt, now);
  if (cells.appliedAt && !applied) {
    problems.push("bad_date");
    kept.push(`投递日期：${line(cells.appliedAt)}`);
  }
  const statusText = line(cells.status);
  const known = sheetStatus(statusText);
  if (statusText && !known) problems.push("unknown_status");
  if (known?.notApplied) problems.push("not_applied");
  if (statusText && (!known || known.detail)) kept.push(`原状态：${statusText}`);

  const met = parseSheetMoment(cells.interviewAt, now, "interview", applied);
  let interview: SheetRecord["interview"] = null;
  if (met?.time) interview = { at: momentDate(met).toISOString(), ...interviewKind(statusText) };
  else if (cells.interviewAt) {
    problems.push(met ? "interview_without_time" : "bad_interview");
    kept.push(`面试时间：${line(cells.interviewAt)}`);
  }
  if (applied?.guessedYear || met?.guessedYear) problems.push("guessed_year");

  const channel = line(cells.channel);
  const method = sheetMethod(channel);
  if (channel && !method) kept.push(`渠道：${channel}`);
  const link = line(cells.link, 2_000);
  const targetUrl = webAddress(link);
  if (link && !targetUrl) kept.push(`链接：${link}`);
  if (cells.note) kept.push(cells.note);

  return {
    problems,
    record: {
      companyName, roleName,
      appliedAt: applied ? momentDate(applied).toISOString() : null,
      status: known?.status ?? (interview && !statusText ? "interviewing" : "applied"),
      deliveryMethod: method ?? (channel ? "other" : "manual"),
      targetUrl,
      contact: line(cells.contact) || null,
      referralCode: line(cells.referralCode) || null,
      interview,
      note: cut(kept.join("\n"), 4_000),
    },
  };
}

/** Half an emoji is left out rather than stored as a broken character. */
function cut(value: string, most: number): string {
  return value.slice(0, most).replace(/[\uD800-\uDBFF]$/u, "");
}

function webAddress(value: string): string | null {
  const text = /^www\./iu.test(value) ? `https://${value}` : value;
  if (!/^https?:\/\/\S+$/iu.test(text)) return null;
  try { return new URL(text) && text; } catch { return null; }
}
