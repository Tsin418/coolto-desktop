/** Saves chosen rows one after the other through the usual writes, and takes a whole batch back. */
import type { ApplicationTrackerDetail } from "../child-types.js";
import { recordStamp } from "../record-stamp.js";
import type { ApplicationCreateInput, ApplicationRecord, ApplicationWriteProposal } from "../types.js";
import type { SheetRecord } from "./plan.js";

type Handle = Promise<Pick<ApplicationWriteProposal, "id"> & Partial<Pick<ApplicationWriteProposal, "duplicate" | "jd">>>;
type Run = (proposalId: string) => Promise<unknown>;

export interface SheetImportPorts {
  applications: {
    get(id: string): Promise<ApplicationRecord>;
    list(options: { jdId: string; limit: number }): Promise<{ items: readonly ApplicationRecord[] }>;
    prepareCreate(input: ApplicationCreateInput): Handle;
    prepareDelete(applicationId: string): Handle;
    executeProposal: Run;
  };
  detail(applicationId: string): Promise<ApplicationTrackerDetail>;
}

export interface ImportedApplication {
  id: string;
  label: string;
  /** What it looked like when the import was done with it; see `recordStamp`. "" if unread: never deleted. */
  stamp: string;
}

export interface ImportOutcome {
  created: ImportedApplication[];
  /** Not saved at all, with what went wrong: a row is saved in one step. */
  failed: Array<{ label: string; reason: unknown }>;
}

export interface RunControl {
  stopped?(): boolean;
  onProgress?(done: number): void;
}

export async function importRecords(
  records: readonly SheetRecord[], ports: SheetImportPorts, control: RunControl,
  into: ImportOutcome = { created: [], failed: [] }, now = Date.now(),
): Promise<ImportOutcome> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const started = new Date().toISOString();
  let done = 0;
  for (const record of records) {
    if (control.stopped?.()) break;
    const label = `${record.companyName} · ${record.roleName}`;
    try {
      const id = await create(record, ports, timezone, now, { started, created: into.created });
      into.created.push({ id, label, stamp: await stampOf(id, ports).catch(() => "") });
    } catch (reason) {
      into.failed.push({ label, reason });
    }
    control.onProgress?.(++done);
  }
  return into;
}

async function create(
  record: SheetRecord, ports: SheetImportPorts, timezone: string, now: number, run: { started: string; created: readonly ImportedApplication[] },
): Promise<string> {
  const { companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode, status, interview, note } = record;
  const proposal = await ports.applications.prepareCreate({
    companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode,
    source: "other", pendingConfirmation: false,
    history: { status, note, interview: interview && {
      roundNumber: interview.round, interviewType: interview.type, scheduledAt: interview.at, timezone,
      status: Date.parse(interview.at) >= now ? (status === "rejected" ? "canceled" : "scheduled") : "completed",
    } },
  });
  // The table was compared with what was saved when it was shown. A notice, the chat or the fill window
  // may have recorded this one since, while the rows before it were saved.
  if (proposal.duplicate && proposal.jd) {
    const { items } = await ports.applications.list({ jdId: proposal.jd.id, limit: 500 });
    if (items.some((item) => item.createdAt >= run.started && !run.created.some(({ id }) => id === item.id))) {
      throw new Error("刚才在别处已经记录过这条投递");
    }
  }
  return (await ports.applications.executeProposal(proposal.id) as ApplicationRecord).id;
}

const stampOf = (id: string, ports: SheetImportPorts): Promise<string> =>
  recordStamp(id, { get: ports.applications.get, detail: ports.detail });

export interface UndoOutcome {
  removed: number;
  /** Changed since the import, so left as they are. */
  kept: ImportedApplication[];
  failed: ImportedApplication[];
}

export async function undoImport(
  created: readonly ImportedApplication[], ports: SheetImportPorts, control: RunControl,
): Promise<UndoOutcome> {
  const outcome: UndoOutcome = { removed: 0, kept: [], failed: [] };
  let done = 0;
  // The newest first: the job two rows share goes with the row that made it.
  for (const item of [...created].reverse()) {
    if (control.stopped?.()) break;
    // One the user has deleted since is already gone.
    const stamp = await stampOf(item.id, ports).catch(() => undefined);
    if (stamp !== undefined && stamp !== item.stamp) outcome.kept.push(item);
    else if (stamp !== undefined) {
      try {
        await ports.applications.executeProposal((await ports.applications.prepareDelete(item.id)).id);
        outcome.removed += 1;
      } catch {
        outcome.failed.push(item);
      }
    }
    control.onProgress?.(++done);
  }
  return outcome;
}
