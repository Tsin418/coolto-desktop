import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { SubmissionCardDetails } from "../../../agent-task/submission-approval.js";
import type {
  SubmissionIntentV1,
  SubmissionReceiptV1,
} from "../../../agent-task/submission-types.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import { syncReceiptToTracker, type ApplicationRecords } from "./submission-tracker-sync.js";

export class SubmissionReceiptRecovery {
  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly applications: ApplicationProposalService,
    private readonly records?: ApplicationRecords,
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
    return syncReceiptToTracker({
      submissions: this.harness.submissions, proposals: this.applications, records: this.records,
    }, intent, receipt.id);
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
}

function assertMayHaveReachedSite(receipt: SubmissionReceiptV1): void {
  if (receipt.status !== "failed") return;
  throw new Error("本次投递没有点击提交，不能确认为已投递；请重新准备并由用户确认后再提交");
}
