/** Saves chosen rows one after the other through the usual writes, and takes a whole batch back. */
import type { ApplicationTrackerDetail, InterviewInput, NoteInput } from "../child-types.js";
import type {
  ApplicationCreateInput, ApplicationRecord, ApplicationTransitionInput,
} from "../types.js";
import type { SheetRecord } from "./plan.js";

type Handle = Promise<{ id: string }>;
type Run = (proposalId: string) => Promise<unknown>;

export interface SheetImportPorts {
  applications: {
    get(id: string): Promise<ApplicationRecord>;
    prepareCreate(input: ApplicationCreateInput): Handle;
    prepareTransition(input: { applicationId: string; transition: ApplicationTransitionInput }): Handle;
    prepareDelete(applicationId: string): Handle;
    executeProposal: Run;
  };
  interviews: { prepareCreate(input: { applicationId: string; value: InterviewInput }): Handle; executeProposal: Run };
  notes: { prepareCreate(input: { applicationId: string; value: NoteInput }): Handle; executeProposal: Run };
  detail(applicationId: string): Promise<ApplicationTrackerDetail>;
}

export interface ImportedApplication {
  id: string;
  label: string;
  /** What it looked like when the import was done with it; see `stampOf`. "" if unread: never deleted. */
  stamp: string;
}

export interface ImportOutcome {
  created: ImportedApplication[];
  /** Saved, or not saved at all, with what went wrong. */
  failed: Array<{ label: string; reason: unknown; partly: boolean }>;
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
  let done = 0;
  for (const record of records) {
    if (control.stopped?.()) break;
    const label = `${record.companyName} · ${record.roleName}`;
    let id: string | undefined;
    try {
      id = await create(record, ports);
      await complete(id, record, ports, timezone, now);
    } catch (reason) {
      into.failed.push({ label, reason, partly: Boolean(id) });
    }
    if (id) into.created.push({ id, label, stamp: await stampOf(id, ports).catch(() => "") });
    control.onProgress?.(++done);
  }
  return into;
}

async function create(record: SheetRecord, ports: SheetImportPorts): Promise<string> {
  const { companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode } = record;
  const proposal = await ports.applications.prepareCreate({
    companyName, roleName, appliedAt, deliveryMethod, targetUrl, contact, referralCode,
    source: "other", pendingConfirmation: false,
  });
  return (await ports.applications.executeProposal(proposal.id) as ApplicationRecord).id;
}

async function complete(
  applicationId: string, record: SheetRecord, ports: SheetImportPorts, timezone: string, now: number,
): Promise<void> {
  if (record.status !== "applied") {
    const proposal = await ports.applications.prepareTransition({
      applicationId, transition: { toStatus: record.status, occurredAt: record.appliedAt, reason: null },
    });
    await ports.applications.executeProposal(proposal.id);
  }
  if (record.interview) {
    const { at, type, round } = record.interview;
    const proposal = await ports.interviews.prepareCreate({ applicationId, value: {
      roundNumber: round, interviewType: type, scheduledAt: at, timezone,
      status: Date.parse(at) >= now ? (record.status === "rejected" ? "canceled" : "scheduled") : "completed",
    } });
    await ports.interviews.executeProposal(proposal.id);
  }
  if (record.note) {
    const proposal = await ports.notes.prepareCreate({ applicationId, value: { noteType: "general", content: record.note } });
    await ports.notes.executeProposal(proposal.id);
  }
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
