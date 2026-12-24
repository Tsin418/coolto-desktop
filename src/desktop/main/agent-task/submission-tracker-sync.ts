import { canonicalHash } from "../../../agent-task/canonical-hash.js";
import type { JsonValue } from "../../../agent-task/json-types.js";
import type { SubmissionStore } from "../../../agent-task/submission-store.js";
import type { SubmissionIntentV1, SubmissionReceiptV1 } from
  "../../../agent-task/submission-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import { hasResume } from "../application-library/application-proposal-view.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { KeyedSerialQueue } from "./keyed-serial-queue.js";
import { createApplicationInput } from "./submission-application-input.js";

export type ApplicationRecords = Pick<ApplicationSyncStore, "listApplications">;

/**
 * One Tracker sync per receipt at a time, shared by every caller: the model's
 * sync_submission_receipt, a receipt-confirm approval and the user's 已投递 can
 * overlap, and each would otherwise pass the duplicate check and create an Application.
 */
const receiptSyncs = new KeyedSerialQueue();

/** Creates (or finds) the one Application a submission receipt stands for and links it. */
export function syncReceiptToTracker(
  target: {
    submissions: Pick<SubmissionStore, "getReceipt" | "linkApplication">;
    proposals: ApplicationProposalService;
    records?: ApplicationRecords | undefined;
  },
  intent: SubmissionIntentV1,
  receiptId: string,
): Promise<SubmissionReceiptV1> {
  return receiptSyncs.run(receiptId, async () => {
    // Read inside the queue: an earlier sync may have linked it meanwhile.
    const receipt = await target.submissions.getReceipt(receiptId);
    if (receipt.applicationId || receipt.status === "failed") return receipt;
    if (receipt.status === "pending" && !receipt.userConfirmedAt) return receipt;
    const { jdId, resumeId, targetUrl, resumeContentHash } = intent;
    const existing = await target.proposals.findExistingBySubmissionKey({
      dedupeKey: canonicalHash({ jdId, resumeId, targetUrl } as JsonValue),
      jdId, resumeId, resumeContentHash,
    }) ?? await addedByHand(target.records, intent);
    const applicationId = existing?.id ?? await createApplication(target.proposals, intent);
    return target.submissions.linkApplication(receipt.id, applicationId);
  });
}

/** prepare() refused while a record existed, so a later one is the user's own entry for it. */
async function addedByHand(
  records: ApplicationRecords | undefined, intent: SubmissionIntentV1,
): Promise<ApplicationRecord | undefined> {
  if (!records) return undefined;
  const page = await records.listApplications({ jdId: intent.jdId, limit: 500 });
  return page.items.filter((item) => item.createdAt >= intent.preparedAt
    && (!hasResume(item) || item.resumeId === intent.resumeId))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))[0];
}

async function createApplication(
  proposals: ApplicationProposalService, intent: SubmissionIntentV1,
): Promise<string> {
  const proposal = await proposals.prepareCreate(createApplicationInput({
    jdId: intent.jdId, resumeId: intent.resumeId,
    company: intent.company, role: intent.role, targetUrl: intent.targetUrl,
    ...(intent.startedAt ? { appliedAt: intent.startedAt } : {}),
  }), {
    jdId: intent.jdId, resumeId: intent.resumeId, jdTitleSnapshot: intent.role,
    resumeTitleSnapshot: intent.resumeTitle, resumeContentHashSnapshot: intent.resumeContentHash,
  });
  if (proposal.duplicate) {
    throw new Error("同一岗位和简历已有投递记录，请到「投递与面试」里核对后再处理");
  }
  return (await proposals.execute(proposal.id)).id;
}
