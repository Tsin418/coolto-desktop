/** Saves chosen rows one after the other through the usual writes, and takes a whole batch back. */
import type { SheetImportItem } from "../../desktop/shared/types/sheet-batches.js";
import type { ApplicationTrackerDetail } from "../child-types.js";
import { recordStamp } from "../record-stamp.js";
import {
  APPLICATION_GONE, type ApplicationCreateInput, type ApplicationDeleteHandle, type ApplicationRecord,
  type ApplicationWriteProposal,
} from "../types.js";
import type { SheetRecord } from "./plan.js";

type Handle = Promise<Pick<ApplicationWriteProposal, "id"> & Partial<Pick<ApplicationWriteProposal, "duplicate" | "jd">>>;
type Run = (proposalId: string) => Promise<unknown>;

export interface SheetImportPorts {
  applications: {
    get(id: string): Promise<ApplicationRecord>;
    list(options: { jdId: string; limit: number }): Promise<{ items: readonly ApplicationRecord[] }>;
    prepareCreate(input: ApplicationCreateInput): Handle;
    prepareDelete(applicationId: string, brought?: string): Handle & Promise<Pick<ApplicationDeleteHandle, "keptJob">>;
    executeProposal: Run;
  };
  detail(applicationId: string): Promise<ApplicationTrackerDetail>;
  /** True when the user has put an interview of it into the calendar of the system. */
  inCalendar?(applicationId: string): Promise<boolean>;
}

export type ImportedApplication = SheetImportItem;

export interface ImportOutcome {
  created: ImportedApplication[];
  /** Not saved at all, with what went wrong: a row is saved in one step. */
  failed: Array<{ label: string; reason: unknown }>;
}

export interface RunControl {
  /** Jobs that earlier imports brought in; see `SheetImportItem.job`. */
  brought?: Iterable<string>;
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
  const started = new Date().toISOString();
  const brought = new Set(control.brought);
  let done = 0;
  for (const record of records) {
    if (control.stopped?.()) break;
    const label = `${record.companyName} · ${record.roleName}`;
    try {
      const { id, jdId, newJob } = await create(record, ports, timezone, now, { started, created: into.created });
      if (jdId && newJob === jdId) brought.add(jdId);
      const item = { id, label, stamp: await stampOf(id, ports).catch(() => ""), ...(jdId && brought.has(jdId) ? { job: jdId } : {}) };
      into.created.push(item);
      control.onCreated?.(item);
    } catch (reason) {
      into.failed.push({ label, reason });
    }
    control.onProgress?.(++done);
  }
  return into;
}

async function create(
  record: SheetRecord, ports: SheetImportPorts, timezone: string, now: number, run: { started: string; created: readonly ImportedApplication[] },
): Promise<{ id: string; jdId: string | null; newJob: string | undefined }> {
  const { companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode, status, interview, note, offer } = record;
  const proposal = await ports.applications.prepareCreate({
    companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode,
    source: "other", pendingConfirmation: false,
    history: { status, note, ...(offer ? { offer } : {}), interview: interview && {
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
  const { id, jdId } = await ports.applications.executeProposal(proposal.id) as ApplicationRecord;
  return { id, jdId, newJob: proposal.jd?.created ? proposal.jd.id : undefined };
}

const stampOf = (id: string, ports: SheetImportPorts): Promise<string> =>
  recordStamp(id, { get: ports.applications.get, detail: ports.detail });

export interface UndoOutcome {
  removed: number;
  /** Deleted by the user before the undo. */
  gone: number;
  /** Changed since the import, so left as they are. */
  kept: ImportedApplication[];
  failed: ImportedApplication[];
  /** Jobs that stayed behind their deleted records, for the messages the user wrote for them. */
  jobsKept?: number;
}

export async function undoImport(
  created: readonly ImportedApplication[], ports: SheetImportPorts, control: RunControl,
): Promise<UndoOutcome> {
  const outcome: UndoOutcome = { removed: 0, gone: 0, kept: [], failed: [] };
  let done = 0;
  // The newest first: the job two rows share goes with the row that made it.
  for (const item of [...created].reverse()) {
    if (control.stopped?.()) break;
    try {
      // An event in the calendar of the system would stay behind without its record.
      if (await stampOf(item.id, ports) !== item.stamp || await ports.inCalendar?.(item.id)) outcome.kept.push(item);
      else {
        const prepared = await ports.applications.prepareDelete(item.id, item.job);
        await ports.applications.executeProposal(prepared.id);
        outcome.removed += 1;
        // Only a job this import brought in would have gone with it.
        if (item.job && prepared.keptJob) outcome.jobsKept = (outcome.jobsKept ?? 0) + 1;
      }
      control.onSettled?.(item);
    } catch (reason) {
      // One the user has deleted since is done with; one that cannot be read or deleted now may be later.
      if (String(reason).includes(APPLICATION_GONE)) {
        outcome.gone += 1;
        control.onSettled?.(item);
      } else outcome.failed.push(item);
    }
    control.onProgress?.(++done);
  }
  return outcome;
}
