/** "I have applied" from the fill window: the same record, checks and undo as the apply panel. */
import { recordStamp, type StampSources } from "../../../tracker/record-stamp.js";
import type { ApplicationCreateInput } from "../../../tracker/types.js";
import type { FillPadRecordResult } from "../../shared/types/fill-pad.js";
import { appliedRecord } from "../../renderer/src/apply/apply-ways.js";
import type { PadJob } from "./fill-pad-job.js";

export interface PadRecordSources extends StampSources {
  prepareCreate(input: ApplicationCreateInput): Promise<{ id: string; duplicate?: unknown }>;
  prepareDelete(applicationId: string): Promise<{ id: string }>;
  execute(proposalId: string): Promise<{ id: string; updatedAt?: string }>;
  exists(applicationId: string): Promise<boolean>;
}

export type PadRecorded = { jdId: string; applicationId: string; name: string; stamp: string };

export async function recordFromPad(
  sources: PadRecordSources, job: PadJob, input: { again: boolean; company?: string }, now = new Date(),
): Promise<FillPadRecordResult & { record?: PadRecorded }> {
  const { jd, referral, resume, view } = job;
  const [last] = jd.applications;
  const initial = appliedRecord(jd, view.way, resume?.choice, now, referral);
  if (!initial.companyName) {
    const named = input.company?.trim();
    if (!named) return { status: "company" };
    initial.companyName = named;
  }
  const proposal = await sources.prepareCreate(initial);
  if (!input.again && (proposal.duplicate || last)) {
    return { status: "repeated", date: last?.appliedAt ?? last?.createdAt ?? null };
  }
  const saved = await sources.execute(proposal.id);
  return {
    status: "recorded",
    record: {
      jdId: jd.id, applicationId: saved.id, name: `${initial.companyName} · ${initial.roleName}`,
      // Unread, it is never taken back; the record itself is saved.
      stamp: await recordStamp(saved.id, sources).catch(() => ""),
    },
  };
}

export async function undoFromPad(sources: PadRecordSources, record: PadRecorded): Promise<void> {
  // Deleted on the applications page meanwhile, there is nothing left to take back.
  if (!await sources.exists(record.applicationId)) return;
  if (await recordStamp(record.applicationId, sources) !== record.stamp) {
    throw new Error("这条投递记录之后改过了，要删除请到「投递与面试」里处理");
  }
  await sources.execute((await sources.prepareDelete(record.applicationId)).id);
}
