import type { SubmissionStore } from "../../../agent-task/submission-store.js";

export interface SubmissionKey {
  jdId: string;
  resumeId: string;
  targetUrl: string;
}

/**
 * Refuses to prepare a job again while an earlier application for it is unsettled: handed to
 * the user, or sent by an older version without a tracker record. A second one could reach the
 * company twice.
 */
export async function assertNoUnresolvedSubmission(
  submissions: SubmissionStore,
  key: SubmissionKey,
): Promise<void> {
  for (const { intent, receipt } of await submissions.listForSubmissionKey(key)) {
    if (receipt) {
      if (receipt.applicationId || receipt.status === "failed") continue;
      const state = receipt.status === "pending" ? "还没核对是否已提交" : "已提交，投递记录还没写入";
      throw new Error(
        `这个岗位已有一次投递${state}（回执 ${receipt.id}），不能再准备一次。` +
        "写入投递记录用 sync_submission_receipt；是否已提交不清楚时先问用户，" +
        "再调用 confirm_submission_receipt。用户也可以在任务页的「待核对的投递」里自己选择：" +
        "已投递，或标记为未投递后重新发起。",
      );
    }
    if (intent.startedAt) {
      throw new Error(
        "这个岗位有一次投递在旧版本里中断了，还没核对是否已提交，不能再准备一次。" +
        "请用户在任务页的「待核对的投递」里选择「已投递」或「标记为未投递」。",
      );
    }
  }
}
