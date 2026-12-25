/** What each row of a table would become, and what the user should look at before it is saved. */
import type { InterviewType } from "../child-types.js";
import type { ApplicationDeliveryMethod } from "../delivery-method.js";
import type { ApplicationOffer } from "../offer.js";
import type { ApplicationStatus } from "../types.js";
import { headingField, SHEET_FIELDS, type SheetColumn, type SheetField } from "./columns.js";
import { companyKey, repeats, type CompanyKey } from "./company.js";
import { dayText, momentDate, parseSheetMoment } from "./dates.js";
import { unguardCell } from "./delimited.js";
import { rowOffer } from "./offer-row.js";
import { interviewKind, sheetMethod, sheetStatus } from "./words.js";

export type SheetProblem =
  | "missing_company" | "missing_role" | "not_applied" | "duplicate_saved" | "duplicate_in_table"
  | "unknown_status" | "guessed_year" | "bad_date" | "bad_interview" | "interview_without_time"
  | "maybe_duplicate" | "withdrawn" | "not_a_record";

/** Rows with one of these are left unticked; one without a company or a role cannot be saved at all. */
const LEFT_OUT: readonly SheetProblem[] =
  ["missing_company", "missing_role", "duplicate_saved", "duplicate_in_table", "not_applied", "not_a_record"];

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
  offer: ApplicationOffer | null;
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

export interface PlanOptions {
  /** A column whose heading is not a word for notes keeps that heading in front of its cells. */
  headings?: readonly string[];
  /** The status the user picked, by row. */
  statuses?: ReadonlyMap<number, ApplicationStatus>;
}

export function planRows(
  rows: readonly (readonly string[])[], columns: readonly SheetColumn[],
  existing: readonly KnownApplication[], now = new Date(), options: PlanOptions = {},
): PlannedRow[] {
  const roleKey = (role: string) => role.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
  const added = <T>(map: Map<string, T[]>, key: string, value: T) => map.set(key, [...map.get(key) ?? [], value]);
  const saved = new Map<string, CompanyKey[]>();
  for (const item of existing) added(saved, roleKey(item.roleName), companyKey(item.companyName));
  const seen = new Map<string, CompanyKey[]>();
  /** The row that stands for each job of the table. */
  const standing: { key: string; company: CompanyKey; row: PlannedRow }[] = [];
  const planned: PlannedRow[] = rows.map((cells, index) => {
    const { record, problems } = planRow(cellsByField(cells, columns, options.headings), now, options.statuses?.get(index));
    const { companyName, roleName, appliedAt } = record;
    let repeated: (typeof standing)[number] | undefined;
    let job: { key: string; company: CompanyKey } | undefined;
    if (notARecord(companyName, roleName)) problems.push("not_a_record");
    else if (companyName && roleName) {
      const mine = companyKey(companyName);
      // The same job on another day is a second application, not a repeated row.
      const key = `${roleKey(roleName)}\n${appliedAt ? dayText(new Date(appliedAt)) : ""}`;
      const known = repeats(mine, saved.get(roleKey(roleName)) ?? []);
      const before = repeats(mine, seen.get(key) ?? []);
      if (known === "certain") problems.push("duplicate_saved");
      job = { key, company: mine };
      if (before === "certain") {
        problems.push("duplicate_in_table");
        repeated = standing.find((item) => item.key === key && repeats(mine, [item.company]) === "certain");
      }
      if (known !== "certain" && before !== "certain" && (known ?? before)) problems.push("maybe_duplicate");
      added(seen, key, mine);
    }
    const row: PlannedRow = {
      record, problems,
      savable: Boolean(companyName && roleName),
      chosen: !problems.some((problem) => LEFT_OUT.includes(problem)),
    };
    if (repeated) mergeRepeat(repeated, row);
    else if (job) standing.push({ ...job, row });
    return row;
  });
  return planned;
}

/** How far an application got; a refusal closes it whatever came before. */
const REACHED: Record<ApplicationStatus, number> = { applied: 0, no_response: 1, screening: 2, interviewing: 3, offer: 4, rejected: 5 };

/** Two rows of one job: the one that got further is imported, with what only the other one says. */
function mergeRepeat(standing: { row: PlannedRow }, later: PlannedRow): void {
  const earlier = standing.row;
  const further = REACHED[later.record.status] > REACHED[earlier.record.status];
  // A repeat that says nothing new about where it stands adds nothing.
  const news = later.record.note.split("\n").some((line) => line.startsWith("原状态：") && !earlier.record.note.split("\n").includes(line));
  if (!further && !news) return;
  const [kept, other] = further ? [later, earlier] : [earlier, later];
  const lines = [...earlier.record.note.split("\n"), ...later.record.note.split("\n")].filter(Boolean);
  const { record } = kept;
  kept.record = {
    ...record,
    appliedAt: record.appliedAt ?? other.record.appliedAt,
    targetUrl: record.targetUrl ?? other.record.targetUrl,
    contact: record.contact ?? other.record.contact,
    referralCode: record.referralCode ?? other.record.referralCode,
    interview: record.interview ?? other.record.interview,
    note: cut([...new Set(lines)].join("\n"), 4_000),
  };
  if (!further) return;
  later.problems = later.problems.filter((problem) => problem !== "duplicate_in_table");
  if (!earlier.problems.includes("duplicate_in_table")) earlier.problems.push("duplicate_in_table");
  later.chosen = !later.problems.some((problem) => LEFT_OUT.includes(problem));
  earlier.chosen = false;
  standing.row = later;
}

/** A line of totals, or the headings once more where two tables were put together. */
function notARecord(company: string, role: string): boolean {
  return /^(合计|小计|总计|共计|sub ?total|total)($|[\s:：\d(（])/iu.test(company) && /^[\d\s]*$/u.test(role)
    || headingField(company) === "company" && headingField(role) === "role" && company.length <= 8 && role.length <= 8;
}

function cellsByField(
  cells: readonly string[], columns: readonly SheetColumn[], headings: readonly string[] = [],
): Record<SheetField, string> {
  const values = Object.fromEntries(SHEET_FIELDS.map((field) => [field, ""])) as Record<SheetField, string>;
  columns.forEach((field, at) => {
    let value = unguardCell(cells[at]?.trim() ?? "");
    if (!field || !value || EMPTY.test(value)) return;
    const heading = headings[at]?.trim();
    if (field === "note" && heading && headingField(heading) !== "note") value = `${heading}：${value}`;
    values[field] = values[field] ? `${values[field]}\n${value}` : value;
  });
  return values;
}

function planRow(cells: Record<SheetField, string>, now: Date, picked?: ApplicationStatus): { record: SheetRecord; problems: SheetProblem[] } {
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
  // What the user picked settles every doubt about the status.
  if (statusText && !known && !picked) problems.push("unknown_status");
  if (!picked && (known?.notApplied || !statusText && /还没投|尚未投|未投递/u.test(cells.note))) problems.push("not_applied");
  if (known?.withdrawn && !picked) problems.push("withdrawn");
  if (statusText && (!known || known.detail || picked && picked !== known.status)) kept.push(`原状态：${statusText}`);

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
  if (cells.salary) kept.push(`薪资：${line(cells.salary)}`);
  if (cells.note) kept.push(cells.note);
  const status = picked ?? known?.status ?? (interview && !statusText ? "interviewing" : "applied");

  return {
    problems,
    record: {
      companyName, roleName,
      appliedAt: applied ? momentDate(applied).toISOString() : null,
      status,
      deliveryMethod: method ?? (channel ? "other" : "manual"),
      targetUrl,
      contact: line(cells.contact) || null,
      referralCode: line(cells.referralCode) || null,
      interview,
      offer: status === "offer" ? rowOffer(statusText, cells.salary, cells.note, applied ? momentDate(applied) : now,
        /\p{Script=Han}/u.test(companyName + roleName + statusText + cells.salary + cells.note)) : null,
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
