/** Two rows of a table that tell of the same application: one is imported, and nothing the other says is lost. */
import type { ApplicationStatus } from "../types.js";
import { minuteText } from "./dates.js";
import { cut } from "./delimited.js";
import type { PlannedRow, SheetProblem, SheetRecord } from "./plan.js";

/** How far an application got; a refusal closes it whatever came before. */
const REACHED: Record<ApplicationStatus, number> = { applied: 0, no_response: 1, screening: 2, interviewing: 3, offer: 4, rejected: 5 };

/** The row that got further takes the place of `standing.row`; the later one is marked as repeated already. */
export function mergeRepeat(standing: { row: PlannedRow }, later: PlannedRow, leftOut: readonly SheetProblem[]): void {
  const earlier = standing.row;
  // A job only looked at in one row and applied for in the other is an application.
  const out = (row: PlannedRow) => row.problems.some((problem) => problem !== "duplicate_in_table" && leftOut.includes(problem));
  const further = out(earlier) === out(later) ? isFurther(later.record, earlier.record) : out(earlier);
  const [kept, other] = further ? [later, earlier] : [earlier, later];
  // In the order of the table; an address of the other row that is none tells nothing.
  const notes = [earlier, later].flatMap((row) => row.record.note.split("\n").filter((line) => row === kept || !line.startsWith("链接：")));
  kept.record = joined(kept.record, other.record, notes);
  if (!further) return;
  later.problems = later.problems.filter((problem) => problem !== "duplicate_in_table");
  if (!earlier.problems.includes("duplicate_in_table")) earlier.problems.push("duplicate_in_table");
  later.chosen = !out(later);
  earlier.chosen = false;
  standing.row = later;
}

function isFurther(later: SheetRecord, earlier: SheetRecord): boolean {
  const ahead = REACHED[later.status] - REACHED[earlier.status];
  if (ahead) return ahead > 0;
  // Of two rounds only one is stored: the last one, which may still lie ahead.
  return later.interview !== null && (earlier.interview === null || later.interview.at > earlier.interview.at);
}

function joined(record: SheetRecord, other: SheetRecord, notes: string[]): SheetRecord {
  const given = (method: SheetRecord["deliveryMethod"]) => method !== "manual";
  const passed = record.interview && other.interview && record.interview.at !== other.interview.at
    ? [`面试时间：${minuteText(new Date(other.interview.at))}`] : [];
  return {
    ...record,
    appliedAt: record.appliedAt ?? other.appliedAt,
    deliveryMethod: given(record.deliveryMethod) ? record.deliveryMethod : other.deliveryMethod,
    targetUrl: record.targetUrl ?? other.targetUrl,
    contact: record.contact ?? other.contact,
    referralCode: record.referralCode ?? other.referralCode,
    interview: record.interview ?? other.interview,
    offer: record.offer ?? (record.status === "offer" ? other.offer : null),
    note: cut([...new Set([...notes, ...passed].filter(Boolean))].join("\n"), 4_000),
  };
}
