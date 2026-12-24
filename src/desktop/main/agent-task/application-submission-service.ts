import type { JdReader } from "../../../api/types.js";
import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { SubmissionIntentV1, SubmissionReceiptV1 } from "../../../agent-task/submission-types.js";
import type { BrowserAgentController } from "../../../browser/agent-control-types.js";
import type { ResumePublicationGateway } from "../../../resume/save/types.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import type { ManagedResumeUploadService } from "./managed-resume-upload-service.js";
import { createApplicationInput } from "./submission-application-input.js";
import { SubmissionReceiptRecovery } from "./submission-receipt-recovery.js";
import { assertNoUnresolvedSubmission } from "./submission-resubmit-guard.js";
import type { ApplicationRecords } from "./submission-tracker-sync.js";

/** Prepares an application and keeps track of it. The user presses submit; no code here can. */
export class ApplicationSubmissionService {
  readonly #recovery: SubmissionReceiptRecovery;
  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly browser: BrowserAgentController,
    private readonly jds: JdReader,
    private readonly resumes: ResumePublicationGateway,
    private readonly applications: ApplicationProposalService,
    private readonly uploads: ManagedResumeUploadService,
    host: { records?: ApplicationRecords } = {},
  ) {
    this.#recovery = new SubmissionReceiptRecovery(
      conversationId, harness, applications, host.records,
    );
  }
  public async prepare(input: {
    jdId: string;
    resumeId: string;
    targetUrl: string;
    submitFillId: string;
  }): Promise<SubmissionIntentV1> {
    const task = await this.#runningTask();
    const active = await this.harness.grants.getActive(task.id);
    if (!active.grant || active.revocation ||
        !active.grant.allowedActions.includes("browser.submit") ||
        !active.grant.allowedActions.includes("tracker.application.create")) {
      throw new Error("这个任务不包含准备申请，请让用户另建一个任务");
    }
    if (active.grant.assetPolicy.submissionMode !== "confirm_each" ||
        active.grant.assetPolicy.resumeId !== input.resumeId ||
        typeof active.grant.assetPolicy.resumeTitle !== "string" ||
        typeof active.grant.assetPolicy.resumeContentHash !== "string") {
      throw new Error("只能用开始任务时选定的简历准备申请");
    }
    const [jd, resume] = await Promise.all([
      this.jds.getJd(input.jdId),
      this.resumes.getResume(input.resumeId),
    ]);
    if (active.grant.assetPolicy.resumeTitle !== resume.title ||
        active.grant.assetPolicy.resumeContentHash !== resume.contentHash) {
      throw new Error("选定的简历在任务开始后改过，请让用户重新开始这个任务");
    }
    if (resume.qualityStatus !== "passed" || resume.status === "archived" ||
        !/^[0-9a-f]{64}$/u.test(resume.contentHash)) {
      throw new Error("选定的简历未通过质量门槛或已归档，不能用来申请");
    }
    const targetUrl = new URL(input.targetUrl).toString();
    const tab = this.browser.getActiveTab();
    if (!tab?.url || new URL(tab.url).origin !== new URL(targetUrl).origin) {
      throw new Error("当前标签页不是这个岗位的申请页");
    }
    await assertNoUnresolvedSubmission(this.harness.submissions, {
      jdId: jd.id, resumeId: resume.id, targetUrl,
    });
    const applicationInput = createApplicationInput({
      jdId: jd.id,
      resumeId: resume.id,
      company: jd.company ?? "未填写公司",
      role: jd.targetRole ?? jd.title,
      targetUrl,
    });
    const proposal = await this.applications.prepareCreate(applicationInput);
    if (proposal.duplicate) throw new Error("这个岗位和这份简历已有投递记录，不再重复投递");
    return this.harness.submissions.createIntent({
      taskId: task.id, runId: task.activeRunId!, actionTokenId: null,
      applicationProposalId: proposal.id, jdId: jd.id, resumeId: resume.id,
      resumeTitle: resume.title, resumeContentHash: resume.contentHash,
      company: applicationInput.companyName, role: applicationInput.roleName,
      targetUrl, tabId: tab.id,
      submitFillId: input.submitFillId, preparedAt: new Date().toISOString(),
      submitBy: "user",
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
  }
  public syncToTracker(
    intent: SubmissionIntentV1,
    receipt: SubmissionReceiptV1,
  ): Promise<SubmissionReceiptV1> {
    return this.#recovery.syncToTracker(intent, receipt);
  }
  public syncReceipt(receiptId: string): Promise<SubmissionReceiptV1> {
    return this.#recovery.syncReceipt(receiptId);
  }
  public confirmReceipt(
    receiptId: string,
    taskId: string,
  ): Promise<SubmissionReceiptV1> {
    return this.#recovery.confirmReceipt(receiptId, taskId);
  }
  public assertReceiptAuthority(
    receiptId: string,
  ): ReturnType<SubmissionReceiptRecovery["assertReceiptAuthority"]> {
    return this.#recovery.assertReceiptAuthority(receiptId);
  }
  public async confirm(intentId: string): Promise<SubmissionIntentV1> {
    const at = new Date().toISOString();
    const intent = await this.harness.submissions.confirmIntent(intentId, at);
    await this.harness.submissionDecisions.handOver(intentId, at);
    return intent;
  }
  public async reject(intentId: string): Promise<SubmissionIntentV1> {
    const intent = await this.harness.submissions.rejectIntent(
      intentId, new Date().toISOString(),
    );
    await this.uploads.cleanupTask(intent.taskId).catch(() => undefined);
    return intent;
  }
  async #runningTask() {
    const task = await this.harness.tasks.findRunningByConversation(this.conversationId);
    if (!task?.activeRunId) throw new Error("只有运行中的任务才能准备申请");
    return task;
  }
}
