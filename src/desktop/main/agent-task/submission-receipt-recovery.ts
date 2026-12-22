import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import { canonicalHash } from "../../../agent-task/canonical-hash.js";
import type { JsonValue } from "../../../agent-task/json-types.js";
import type { SubmissionCardDetails } from "../../../agent-task/submission-approval.js";
import type {
  SubmissionIntentV1,
  SubmissionReceiptV1,
} from "../../../agent-task/submission-types.js";
import type {
  ApplicationRecord,
  ApplicationTombstone,
} from "../../../tracker/types.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import { KeyedSerialQueue } from "./keyed-serial-queue.js";
import { createApplicationInput } from "./submission-application-input.js";

/**
 * One Tracker sync per receipt at a time, shared by every service instance:
 * the model's sync_submission_receipt can overlap a receipt-confirm approval,
 * and both would otherwise pass the duplicate check and create two Applications.
 */
const receiptSyncs = new KeyedSerialQueue();

export class SubmissionReceiptRecovery {
  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly applications: ApplicationProposalService,
  ) {}

  public async existingReceipt(
    intent: SubmissionIntentV1,
  ): Promise<SubmissionReceiptV1 | undefined> {
    if (!intent.submissionReceiptId) return undefined;
    return (await this.harness.submissions.list(intent.taskId))
      .find((value) => value.id === intent.submissionReceiptId);
  }

  public syncToTracker(
    intent: SubmissionIntentV1,
    receipt: SubmissionReceiptV1,
  ): Promise<SubmissionReceiptV1> {
    return receiptSyncs.run(receipt.id, async () => this.#syncToTracker(
      intent,
      // Re-read inside the queue: an earlier sync may have linked it meanwhile.
      await this.harness.submissions.getReceipt(receipt.id),
    ));
  }

  async #syncToTracker(
    intent: SubmissionIntentV1,
    receipt: SubmissionReceiptV1,
  ): Promise<SubmissionReceiptV1> {
    if (receipt.applicationId) return receipt;
    if (receipt.status === "pending" && !receipt.userConfirmedAt) return receipt;
    if (receipt.status !== "confirmed" && receipt.status !== "pending") return receipt;
    const existing = await this.applications.findExistingBySubmissionKey({
      dedupeKey: canonicalHash({
        jdId: intent.jdId, resumeId: intent.resumeId, targetUrl: intent.targetUrl,
      } as JsonValue),
      jdId: intent.jdId, resumeId: intent.resumeId,
      resumeContentHash: intent.resumeContentHash,
    });
    const application = existing ?? await this.#createFreshApplication(intent);
    return this.harness.submissions.linkApplication(receipt.id, application.id);
  }

  public async syncReceipt(receiptId: string): Promise<SubmissionReceiptV1> {
    const { receipt, intent } = await this.#receiptForCurrentTask(receiptId);
    return this.syncToTracker(intent, receipt);
  }

  public async confirmReceipt(
    receiptId: string,
    taskId: string,
  ): Promise<SubmissionReceiptV1> {
    const { receipt, intent } = await this.#receiptForCurrentTask(receiptId);
    if (receipt.taskId !== taskId) {
      throw new Error("SubmissionReceipt 与 Approval task 不一致");
    }
    assertMayHaveReachedSite(receipt);
    const confirmed = await this.harness.submissions.confirmReceipt(
      receipt.id, new Date().toISOString(),
    );
    return this.syncToTracker(intent, confirmed);
  }

  public async assertReceiptAuthority(
    receiptId: string,
  ): Promise<{ taskId: string; submission: SubmissionCardDetails }> {
    const task = await this.harness.tasks.findRunningByConversation(
      this.conversationId,
    );
    if (!task?.activeRunId) {
      throw new Error("SubmissionReceipt 与当前 AgentTask/Conversation 不一致");
    }
    const { receipt, intent } = await this.harness.submissions.getReceiptForConversation(
      receiptId, this.conversationId, task.id,
    );
    assertMayHaveReachedSite(receipt);
    const { company, role, resumeTitle, targetUrl } = intent;
    return { taskId: task.id, submission: { company, role, resumeTitle, targetUrl } };
  }

  async #receiptForCurrentTask(
    receiptId: string,
  ): Promise<{ receipt: SubmissionReceiptV1; intent: SubmissionIntentV1 }> {
    const receipt = await this.harness.submissions.getReceipt(receiptId);
    const task = await this.harness.tasks.get(receipt.taskId);
    const active = await this.harness.tasks.findRunningByConversation(
      this.conversationId,
    );
    const running = task.status === "running" &&
      task.activeRunId !== null && active?.id === task.id;
    const approvalWaiting = task.status === "waiting" &&
      task.waiting?.reason === "approval" && !active;
    if (!running && !approvalWaiting) {
      throw new Error("SubmissionReceipt 与当前 AgentTask/Conversation 不一致");
    }
    return this.harness.submissions.getReceiptForConversation(
      receiptId, this.conversationId, task.id,
    );
  }

  async #createFreshApplication(
    intent: SubmissionIntentV1,
  ): Promise<ApplicationRecord | ApplicationTombstone> {
    const proposal = await this.applications.prepareCreate(createApplicationInput({
      jdId: intent.jdId, resumeId: intent.resumeId,
      company: intent.company, role: intent.role, targetUrl: intent.targetUrl,
    }));
    if (proposal.duplicate ||
        proposal.resumeContentHashSnapshot !== intent.resumeContentHash) {
      throw new Error("投递恢复资产已变化或已有重复记录，请重新检查后再确认");
    }
    return this.applications.execute(proposal.id);
  }
}

function assertMayHaveReachedSite(receipt: SubmissionReceiptV1): void {
  if (receipt.status !== "failed") return;
  throw new Error("本次投递没有点击提交，不能确认为已投递；请重新准备并由用户确认后再提交");
}
