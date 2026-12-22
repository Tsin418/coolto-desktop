import type { JdReader } from "../../../api/types.js";
import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import { canonicalHash } from "../../../agent-task/canonical-hash.js";
import type { JsonValue } from "../../../agent-task/json-types.js";
import type { SubmissionIntentV1, SubmissionReceiptV1 } from "../../../agent-task/submission-types.js";
import type { BrowserAgentController } from "../../../browser/agent-control-types.js";
import { isBrowserSitePolicyAllowed } from "../../../browser/site-policy-registry.js";
import type { ResumePublicationGateway } from "../../../resume/save/types.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import type { ManagedResumeUploadService } from "./managed-resume-upload-service.js";
import { createApplicationInput } from "./submission-application-input.js";
import { clickAndConfirmSubmission, type SubmissionOutcome } from "./submission-confirmation.js";
import { SubmissionReceiptRecovery } from "./submission-receipt-recovery.js";
import {
  assertNoUnresolvedSubmission, submissionClaims, submissionQueueKey,
} from "./submission-resubmit-guard.js";
import type { ApplicationRecords } from "./submission-tracker-sync.js";
/** Only a certain "not attempted" may be `failed`: that status lets the job be prepared again. */
const RESULT_OF = {
  confirmed: { action: "succeeded", receipt: "confirmed", errorCode: null },
  uncertain: { action: "uncertain", receipt: "pending", errorCode: "submission_confirmation_uncertain" },
  not_attempted: { action: "failed", receipt: "failed", errorCode: "submission_not_attempted" },
} as const;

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
    private readonly host: {
      records?: ApplicationRecords;
      /** Whether the host may click submit on this origin; elsewhere the user does it. */
      canSubmit?: (origin: string) => boolean;
    } = {},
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
      throw new Error("DelegationGrant 未同时授权 browser.submit 和 Tracker 创建");
    }
    if (active.grant.assetPolicy.submissionMode !== "confirm_each" ||
        active.grant.assetPolicy.resumeId !== input.resumeId ||
        typeof active.grant.assetPolicy.resumeTitle !== "string" ||
        typeof active.grant.assetPolicy.resumeContentHash !== "string") {
      throw new Error("本次投递必须使用 DelegationGrant 冻结的简历并逐次确认");
    }
    const [jd, resume] = await Promise.all([
      this.jds.getJd(input.jdId),
      this.resumes.getResume(input.resumeId),
    ]);
    if (active.grant.assetPolicy.resumeTitle !== resume.title ||
        active.grant.assetPolicy.resumeContentHash !== resume.contentHash) {
      throw new Error("DelegationGrant 冻结的 Resume 标题或版本已变化");
    }
    if (resume.qualityStatus !== "passed" || resume.status === "archived" ||
        !/^[0-9a-f]{64}$/u.test(resume.contentHash)) {
      throw new Error("实际投递 Resume 未通过质量门槛、已归档或缺少有效 hash");
    }
    const targetUrl = new URL(input.targetUrl).toString();
    const canSubmit = this.host.canSubmit ??
      ((origin: string) => isBrowserSitePolicyAllowed(origin, "browser_submit"));
    const tab = this.browser.getActiveTab();
    if (!tab?.url || new URL(tab.url).origin !== new URL(targetUrl).origin) {
      throw new Error("当前标签页与目标投递 URL origin 不一致");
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
    if (proposal.duplicate) throw new Error("同一 JD/Resume 已有投递记录，托管模式拒绝重复投递");
    return this.harness.submissions.createIntent({
      taskId: task.id, runId: task.activeRunId!, actionTokenId: null,
      applicationProposalId: proposal.id, jdId: jd.id, resumeId: resume.id,
      resumeTitle: resume.title, resumeContentHash: resume.contentHash,
      company: applicationInput.companyName, role: applicationInput.roleName,
      targetUrl, tabId: tab.id,
      submitFillId: input.submitFillId, preparedAt: new Date().toISOString(),
      submitBy: canSubmit(new URL(targetUrl).origin) ? "app" : "user",
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
  }
  public async submit(input: {
    intentId: string;
    confirmationKind: "url" | "text" | "element";
    confirmationValue: string;
    timeoutMs?: number;
  }): Promise<SubmissionReceiptV1> {
    let intent = await this.harness.submissions.getIntent(input.intentId);
    if (!intent.confirmedByUserAt || intent.rejectedByUserAt) {
      throw new Error("本次岗位投递尚未获得用户最终确认");
    }
    await this.#assertRunningIntent(intent);
    const existing = await this.#recovery.existingReceipt(intent);
    if (existing) return existing;
    if (intent.startedAt) return this.#finalize(intent, "uncertain");
    const tab = this.browser.getActiveTab();
    if (!tab?.url || tab.id !== intent.tabId || Date.now() >= Date.parse(intent.expiresAt) ||
        new URL(tab.url).origin !== new URL(intent.targetUrl).origin) {
      throw new Error("SubmissionIntent 已过期或页面上下文已变化");
    }
    const prepared = intent;
    const claim = await submissionClaims.run(submissionQueueKey(prepared), async () => {
      await assertNoUnresolvedSubmission(this.harness.submissions, prepared, prepared.id);
      const authorized = await this.#authorize(prepared);
      return this.harness.submissions.claimIntent(authorized.id, new Date().toISOString());
    });
    intent = claim.intent;
    if (!claim.claimed) {
      return (await this.#recovery.existingReceipt(intent)) ?? this.#finalize(intent, "uncertain");
    }
    const outcome = await clickAndConfirmSubmission(this.browser, intent.submitFillId, {
      kind: input.confirmationKind, value: input.confirmationValue,
      ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs }),
    });
    return this.#finalize(intent, outcome);
  }
  async #finalize(
    intent: SubmissionIntentV1,
    outcome: SubmissionOutcome,
  ): Promise<SubmissionReceiptV1> {
    if (!intent.actionTokenId) throw new Error("SubmissionIntent 缺少提交令牌");
    const action = await this.harness.ledger.consume({
      tokenId: intent.actionTokenId,
      toolCallId: `submission:${intent.id}`,
      targetOrigin: new URL(intent.targetUrl).origin,
      tabId: intent.tabId,
      observationHash: null,
      status: RESULT_OF[outcome].action,
      observationAfterHash: null,
      errorCode: RESULT_OF[outcome].errorCode,
    });
    const receipt = await this.harness.submissions.createReceipt({
      taskId: intent.taskId, runId: intent.runId, intentId: intent.id,
      actionReceiptId: action.id, jdId: intent.jdId, resumeId: intent.resumeId,
      resumeContentHash: intent.resumeContentHash, company: intent.company,
      role: intent.role, targetUrl: intent.targetUrl, siteApplicationId: null,
      status: RESULT_OF[outcome].receipt, applicationId: null,
      userConfirmedAt: null, createdAt: new Date().toISOString(),
    });
    await this.#recovery.syncToTracker(intent, receipt).catch(() => undefined);
    const result = (await this.harness.submissions.list(intent.taskId))
      .find((value) => value.id === receipt.id)!;
    // Nothing was sent: the form still needs the staged resume for the next attempt.
    if (outcome !== "not_attempted") {
      await this.uploads.cleanupTask(intent.taskId).catch(() => undefined);
    }
    return result;
  }
  async #authorize(intent: SubmissionIntentV1): Promise<SubmissionIntentV1> {
    const task = await this.#runningTask();
    const active = await this.harness.grants.getActive(task.id);
    if (task.id !== intent.taskId || !active.grant || active.revocation) {
      throw new Error("SubmissionIntent 与当前 AgentTask 授权不一致");
    }
    const tab = this.browser.getActiveTab();
    if (!tab?.url || tab.id !== intent.tabId ||
        new URL(tab.url).origin !== new URL(intent.targetUrl).origin) {
      throw new Error("SubmissionIntent 页面上下文已变化");
    }
    const requestHash = canonicalHash({
      taskId: task.id, runId: task.activeRunId!, jdId: intent.jdId,
      resumeId: intent.resumeId, resumeContentHash: intent.resumeContentHash,
      targetUrl: intent.targetUrl, submitFillId: intent.submitFillId,
    } as JsonValue);
    const token = await this.harness.ledger.issue({
      ownerId: task.ownerId, taskId: task.id, runId: task.activeRunId!,
      toolName: "browser_submit", requestHash, grantHash: active.grant.contentHash,
      targetOrigin: new URL(tab.url).origin, tabId: tab.id,
      observationHash: null,
      expiresAt: new Date(Date.now() + 2 * 60_000).toISOString(),
    });
    return this.harness.submissions.authorizeIntent({
      intentId: intent.id, runId: task.activeRunId!,
      actionTokenId: token.id, expiresAt: token.expiresAt,
    });
  }
  async #assertRunningIntent(intent: SubmissionIntentV1): Promise<void> {
    const task = await this.#runningTask();
    const active = await this.harness.grants.getActive(task.id);
    if (task.id !== intent.taskId || !active.grant || active.revocation) {
      throw new Error("SubmissionIntent 与当前 running AgentTask 不一致");
    }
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
    if (intent.submitBy === "user") await this.harness.submissionDecisions.handOver(intentId, at);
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
    if (!task?.activeRunId) throw new Error("Managed Apply 需要 running AgentTask");
    return task;
  }
}
