import type { SubmissionStore } from "../../../agent-task/submission-store.js";
import { KeyedSerialQueue } from "./keyed-serial-queue.js";

export interface SubmissionKey {
  jdId: string;
  resumeId: string;
  targetUrl: string;
}

/** Serializes guard + claim per JD/Resume/URL across every service instance. */
export const submissionClaims = new KeyedSerialQueue();

export function submissionQueueKey(key: SubmissionKey): string {
  return JSON.stringify([key.jdId, key.resumeId, key.targetUrl]);
}

/**
 * Refuses another site submit while one for the same JD/Resume/URL may
 * already have reached the site: an intent started but has no receipt yet,
 * or its receipt is not linked to a Tracker Application (uncertain result,
 * or confirmed with a failed Tracker write). Another click could file a
 * second real application.
 */
export async function assertNoUnresolvedSubmission(
  submissions: SubmissionStore,
  key: SubmissionKey,
  exceptIntentId?: string,
): Promise<void> {
  for (const { intent, receipt } of await submissions.listForSubmissionKey(key)) {
    if (intent.id === exceptIntentId) continue;
    if (receipt) {
      if (receipt.applicationId || receipt.status === "failed") continue;
      const state = receipt.status === "pending" ? "站点结果待核验" : "已投递、投递记录待写入";
      throw new Error(
        `同一 JD/Resume/投递 URL 已有站点提交回执 ${receipt.id}（${state}），托管模式拒绝再次提交。` +
        "请调用 sync_submission_receipt 重放 Tracker 写入；站点结果不确定时先向用户核实，" +
        "再调用 confirm_submission_receipt。用户也可以在「Agent 任务」页的待核对的投递里自己处理：" +
        "已投递，或标记为未投递后重新发起。",
      );
    }
    if (intent.startedAt) {
      throw new Error(
        `同一 JD/Resume/投递 URL 的 SubmissionIntent ${intent.id} 已开始提交但尚无回执，` +
        "托管模式拒绝再次提交。请用该 intentId 重新调用 browser_submit 对账（不会再次点击），" +
        "再按回执调用 sync_submission_receipt 或 confirm_submission_receipt。" +
        "用户也可以在「Agent 任务」页的待核对的投递里自己处理。",
      );
    }
  }
}
