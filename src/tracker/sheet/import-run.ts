/** Saves chosen rows one after the other through the usual writes, and takes a whole batch back. */
import type { SheetImportItem } from "../../desktop/shared/types/sheet-batches.js";
import type { ApplicationTrackerDetail } from "../child-types.js";
import type { ApplicationCreateInput, ApplicationRecord } from "../types.js";
import type { SheetRecord } from "./plan.js";

type Handle = Promise<{ id: string }>;
type Run = (proposalId: string) => Promise<unknown>;

export interface SheetImportPorts {
  applications: {
    get(id: string): Promise<ApplicationRecord>;
    prepareCreate(input: ApplicationCreateInput): Handle;
    prepareDelete(applicationId: string): Handle;
    executeProposal: Run;
  };
  detail(applicationId: string): Promise<ApplicationTrackerDetail>;
}

export type ImportedApplication = SheetImportItem;

export interface ImportOutcome {
  created: ImportedApplication[];
  /** Not saved at all, with what went wrong: a row is saved in one step. */
  failed: Array<{ label: string; reason: unknown }>;
}

export interface RunControl {
  stopped?(): boolean;
  onProgress?(done: number): void;
  /** Each record as soon as it is saved, so that a quit in the middle keeps the way back. */
  onCreated?(item: ImportedApplication): void;
  /** Each record an undo is finished with: deleted, gone before, or changed and left alone. */
  onSettled?(item: ImportedApplication): void;
}

export async function importRecords(
  records: readonly SheetRecord[], ports: SheetImportPorts, control: RunControl,
  into: ImportOutcome = { created: [], failed: [] }, now = Date.now(),
): Promise<ImportOutcome> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let done = 0;
  for (const record of records) {
    if (control.stopped?.()) break;
    const label = `${record.companyName} · ${record.roleName}`;
    try {
      const id = await create(record, ports, timezone, now);
      const item = { id, label, stamp: await stampOf(id, ports).catch(() => "") };
      into.created.push(item);
      control.onCreated?.(item);
    } catch (reason) {
      into.failed.push({ label, reason });
    }
    control.onProgress?.(++done);
  }
  return into;
}

async function create(record: SheetRecord, ports: SheetImportPorts, timezone: string, now: number): Promise<string> {
  const { companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode, status, interview, note } = record;
  const proposal = await ports.applications.prepareCreate({
    companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode,
    source: "other", pendingConfirmation: false,
    history: { status, note, interview: interview && {
      roundNumber: interview.round, interviewType: interview.type, scheduledAt: interview.at, timezone,
      status: Date.parse(interview.at) >= now ? (status === "rejected" ? "canceled" : "scheduled") : "completed",
    } },
  });
  return (await ports.applications.executeProposal(proposal.id) as ApplicationRecord).id;
}

/** Changes when the user, mail or the chat touched the record or something on it. */
async function stampOf(id: string, ports: SheetImportPorts): Promise<string> {
  const [application, detail] = await Promise.all([ports.applications.get(id), ports.detail(id)]);
  const children = [...detail.interviews, ...detail.notes, ...detail.reminders]
    .map((item) => `${item.id}@${item.updatedAt}`).sort();
  return [application.updatedAt, application.status, ...children].join("|");
}

export interface UndoOutcome {
  removed: number;
  /** Deleted by the user before the undo. */
  gone: number;
  /** Changed since the import, so left as they are. */
  kept: ImportedApplication[];
  failed: ImportedApplication[];
}

export async function undoImport(
  created: readonly ImportedApplication[], ports: SheetImportPorts, control: RunControl,
): Promise<UndoOutcome> {
  const outcome: UndoOutcome = { removed: 0, gone: 0, kept: [], failed: [] };
  let done = 0;
  // The newest first: the job two rows share goes with the row that made it.
  for (const item of [...created].reverse()) {
    if (control.stopped?.()) break;
    // One the user has deleted since is already gone.
    const stamp = await stampOf(item.id, ports).catch(() => undefined);
    let settled = true;
    if (stamp === undefined) outcome.gone += 1;
    else if (stamp !== item.stamp) outcome.kept.push(item);
    else {
      try {
        await ports.applications.executeProposal((await ports.applications.prepareDelete(item.id)).id);
        outcome.removed += 1;
      } catch {
        outcome.failed.push(item);
        settled = false;
      }
    }
    if (settled) control.onSettled?.(item);
    control.onProgress?.(++done);
  }
  return outcome;
}
