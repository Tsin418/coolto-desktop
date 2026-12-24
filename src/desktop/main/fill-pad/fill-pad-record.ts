/** "I have applied" from the fill window: the same record, checks and undo as the apply panel. */
import type { ApplicationCreateInput, ApplicationRecord } from "../../../tracker/types.js";
import { referralFor } from "../../../apply/referral.js";
import type { FillPadRecordResult } from "../../shared/types/fill-pad.js";
import { appliedRecord } from "../../renderer/src/apply/apply-ways.js";
import type { PadJob } from "./fill-pad-job.js";

export interface PadRecordSources {
  list(): Promise<readonly ApplicationRecord[]>;
  prepareCreate(input: ApplicationCreateInput): Promise<{ id: string; duplicate?: unknown }>;
  prepareDelete(applicationId: string): Promise<{ id: string }>;
  execute(proposalId: string): Promise<{ id: string; updatedAt?: string }>;
  get(applicationId: string): Promise<{ updatedAt: string }>;
}

export type PadRecorded = { jdId: string; applicationId: string; name: string; updatedAt: string };

export async function recordFromPad(
  sources: PadRecordSources, job: PadJob, input: { again: boolean; company?: string }, now = new Date(),
): Promise<FillPadRecordResult & { record?: PadRecorded }> {
  const jd = { id: job.view.jdId, title: job.view.title, company: job.view.company, sourceUrl: job.url };
  const role = job.view.items.find(({ id }) => id === "job:role")?.value ?? null;
  const referral = referralFor(
    { way: job.view.way, ...(job.ready.draft.referral ? { referral: job.ready.draft.referral } : {}) }, job.ready.referral);
  const initial = appliedRecord({ ...jd, targetRole: role }, job.view.way, job.resume?.choice, now, referral);
  if (!initial.companyName) {
    const named = input.company?.trim();
    if (!named) return { status: "company" };
    initial.companyName = named;
  }
  const last = (await sources.list()).find((item) => item.jdId === jd.id);
  const proposal = await sources.prepareCreate(initial);
  if (!input.again && (proposal.duplicate || last)) {
    return { status: "repeated", date: last?.appliedAt ?? last?.createdAt ?? null };
  }
  const saved = await sources.execute(proposal.id);
  const { updatedAt } = await sources.get(saved.id);
  return {
    status: "recorded",
    record: { jdId: jd.id, applicationId: saved.id, name: `${initial.companyName} · ${initial.roleName}`, updatedAt },
  };
}

export async function undoFromPad(sources: PadRecordSources, record: PadRecorded): Promise<void> {
  const current = await sources.get(record.applicationId);
  if (current.updatedAt !== record.updatedAt) throw new Error("这条投递记录之后改过了，要删除请到「投递」里处理");
  await sources.execute((await sources.prepareDelete(record.applicationId)).id);
}
