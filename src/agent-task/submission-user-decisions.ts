import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import type { AgentHarnessStateV1 } from "./agent-harness-state.js";
import type { SubmissionIntentV1, SubmissionReceiptV1 } from "./submission-types.js";
import { uuidV7 } from "./uuid-v7.js";

export interface HeldSubmission {
  intent: SubmissionIntentV1;
  receipt: SubmissionReceiptV1 | null;
}

/**
 * What the user says about a submission the app cannot verify itself. Unlike the
 * Agent's receipt tools this needs no running task: the task may be finished,
 * canceled or deleted, and the entry would otherwise block the job for ever.
 */
export class SubmissionUserDecisions {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  /** Submissions that may have reached the site but have no tracker record. */
  public listHeld(): Promise<HeldSubmission[]> {
    return this.repository.read((state) => state.submissionIntents
      .filter((intent) => intent.ownerId === this.ownerId && intent.startedAt !== null)
      .map((intent) => ({ intent, receipt: receiptOf(state, intent) }))
      .filter(({ intent, receipt }) => receipt
        ? !receipt.applicationId && receipt.status !== "failed"
        : !isSubmitting(state, intent))
      .sort((left, right) => right.intent.startedAt!.localeCompare(left.intent.startedAt!)));
  }

  /** The user presses submit on the site: hold the submission as unverified from now on. */
  public handOver(intentId: string, at: string): Promise<SubmissionReceiptV1> {
    return this.repository.update((state) => {
      const intent = this.#intent(state, intentId);
      intent.startedAt ??= at;
      // A card of an older version may still say that the app submits.
      intent.submitBy = "user";
      return receiptOf(state, intent) ?? this.#addReceipt(state, intent, at);
    });
  }

  public confirmSubmitted(
    intentId: string, at: string,
  ): Promise<{ intent: SubmissionIntentV1; receipt: SubmissionReceiptV1 }> {
    return this.repository.update((state) => {
      const { intent, receipt } = this.#held(state, intentId, at);
      if (receipt.status === "failed") throw new Error("这条投递已标记为未投递，请重新准备投递");
      receipt.userConfirmedAt ??= at;
      return { intent, receipt };
    });
  }

  public closeAsNotSubmitted(intentId: string, at: string): Promise<SubmissionReceiptV1> {
    return this.repository.update((state) => {
      const { receipt } = this.#held(state, intentId, at);
      if (receipt.applicationId) {
        throw new Error("这次投递已写入「投递与面试」，请到「投递与面试」里修改或删除");
      }
      if (receipt.status !== "failed") {
        receipt.status = "failed";
        receipt.userConfirmedAt = null;
        receipt.closedByUserAt = at;
      }
      return receipt;
    });
  }

  #held(state: AgentHarnessStateV1, intentId: string, at: string): {
    intent: SubmissionIntentV1; receipt: SubmissionReceiptV1;
  } {
    const intent = this.#intent(state, intentId);
    if (!intent.startedAt) throw new Error("这次投递还没有开始，无需核对");
    const receipt = receiptOf(state, intent);
    if (!receipt && isSubmitting(state, intent)) {
      throw new Error("正在提交并等待网站结果，请稍候再核对");
    }
    return { intent, receipt: receipt ?? this.#addReceipt(state, intent, at) };
  }

  #intent(state: AgentHarnessStateV1, intentId: string): SubmissionIntentV1 {
    const intent = state.submissionIntents.find((value) => value.id === intentId);
    if (!intent || intent.ownerId !== this.ownerId) throw new Error("没有找到这次投递，请刷新后重试");
    return intent;
  }

  #addReceipt(
    state: AgentHarnessStateV1, intent: SubmissionIntentV1, at: string,
  ): SubmissionReceiptV1 {
    const action = state.actionTokens.find((token) => token.id === intent.actionTokenId);
    const receipt: SubmissionReceiptV1 = {
      version: 1, id: uuidV7(), ownerId: this.ownerId,
      taskId: intent.taskId, runId: intent.runId, intentId: intent.id,
      actionReceiptId: action?.receiptId ?? `user-decision:${intent.id}`,
      jdId: intent.jdId, resumeId: intent.resumeId,
      resumeContentHash: intent.resumeContentHash,
      company: intent.company, role: intent.role, targetUrl: intent.targetUrl,
      siteApplicationId: null, status: "pending", applicationId: null,
      userConfirmedAt: null, createdAt: at,
    };
    state.submissionReceipts.push(receipt);
    intent.submissionReceiptId = receipt.id;
    return receipt;
  }
}

function receiptOf(
  state: AgentHarnessStateV1, intent: SubmissionIntentV1,
): SubmissionReceiptV1 | null {
  return state.submissionReceipts.find((value) => value.id === intent.submissionReceiptId) ?? null;
}

/** The run that clicked is still waiting for the site's answer. */
function isSubmitting(state: AgentHarnessStateV1, intent: SubmissionIntentV1): boolean {
  const task = state.tasks.find((value) => value.id === intent.taskId);
  return task?.status === "running" && task.activeRunId === intent.runId;
}
