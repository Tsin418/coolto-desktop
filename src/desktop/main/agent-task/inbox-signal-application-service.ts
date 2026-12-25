import { isDeepStrictEqual } from "node:util";

import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type {
  InboxApplicationProposalResult,
  InboxApplicationProposalView,
} from "../../../inbox-signals/inbox-action-types.js";
import type { ApplicationRecord, ApplicationStatus, ApplicationUpdateInput } from "../../../tracker/types.js";
import { mailHistoryReason, mailStatusPath } from "../../../inbox-signals/mail-tracker-rules.js";
import { noticeSentences, noticeSubject } from "../../../inbox-signals/notice-kind.js";
import { matchNotes, suspicionNotes } from "../../../inbox-signals/mail-update-notes.js";
import { signalMailText } from "../../../inbox-signals/signal-interview-check.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";

interface StoredProposal {
  view: InboxApplicationProposalView;
  // entityVersion only moves on a server ack; with sync off a local edit leaves it
  // unchanged, so the whole Application as prepared is what reveals a local change.
  application: ApplicationRecord;
  executed: InboxApplicationProposalResult | null;
}

export class InboxSignalApplicationService {
  readonly #proposals = new Map<string, StoredProposal>();

  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly applications: ApplicationSyncStore,
  ) {}

  public async prepare(signalId: string): Promise<InboxApplicationProposalView> {
    const task = await this.#runningTask();
    const signal = await this.harness.signals.get(task.id, signalId);
    if (!signal.applicationId) throw new Error("邮件信号尚未可靠关联 Application");
    if (signal.status === "ignored") throw new Error("忽略的邮件信号不能推进 Tracker");
    const application = await this.applications.getApplication(signal.applicationId);
    const mail = await signalMailText(this.harness, signal);
    const action = actionFor(signal.kind, application, noticeSubject(noticeSentences(mail ?? signal.subject)) === "test");
    const saved = mail === null ? [] : (await this.applications.listApplications({ limit: 200 })).items;
    const view: InboxApplicationProposalView = {
      id: uuidV7(), taskId: task.id, signalId: signal.id,
      signalContentHash: signal.contentHash, applicationId: application.id,
      applicationVersion: application.entityVersion,
      companyName: application.companyName, roleName: application.roleName,
      subject: signal.subject, sender: signal.sender,
      confidence: signal.confidence, evidenceQuotes: signal.evidenceQuotes,
      currentStatus: application.status, targetStatus: action.targetStatus,
      clearPendingConfirmation: action.clearPendingConfirmation,
      notes: mail === null ? ["not_compared"]
        : [...matchNotes([mail], application, saved), ...suspicionNotes([mail])],
      preparedAt: new Date().toISOString(),
    };
    this.#proposals.set(view.id, {
      view: structuredClone(view), application: structuredClone(application), executed: null,
    });
    await this.harness.signals.markStatus(
      task.id, signal.id, signal.contentHash, "proposed",
    );
    return structuredClone(view);
  }

  public async execute(proposalId: string): Promise<InboxApplicationProposalResult> {
    const stored = this.#proposals.get(proposalId);
    if (!stored) throw new Error("Inbox Tracker Proposal 不存在或已失效");
    if (stored.executed) return structuredClone(stored.executed);
    const view = stored.view;
    const [signal, current] = await Promise.all([
      this.harness.signals.get(view.taskId, view.signalId),
      this.applications.getApplication(view.applicationId),
    ]);
    if (signal.contentHash !== view.signalContentHash ||
        !isDeepStrictEqual(current, stored.application)) {
      throw new Error("邮件信号或 Application 已变化，请重新检查");
    }
    let application: ApplicationRecord;
    if (view.clearPendingConfirmation) {
      application = await this.applications.updateApplication(
        current.id, confirmedApplicationUpdate(current),
      );
    } else if (view.targetStatus) {
      application = current;
      for (const toStatus of mailStatusPath(current.status, view.targetStatus)) {
        application = await this.applications.transitionApplication(current.id, {
          toStatus, occurredAt: signal.receivedAt, reason: mailHistoryReason(signal),
        });
      }
    } else {
      throw new Error("Inbox Tracker Proposal 没有可执行变更");
    }
    await this.harness.signals.markStatus(
      view.taskId, signal.id, signal.contentHash, "applied",
    );
    const result = { proposalId, signalId: signal.id, application };
    stored.executed = structuredClone(result);
    return result;
  }

  async #runningTask() {
    const task = await this.harness.tasks.findRunningByConversation(this.conversationId);
    if (!task?.activeRunId) throw new Error("Inbox Tracker Proposal 需要 running AgentTask");
    return task;
  }

}

function actionFor(
  kind: string,
  application: ApplicationRecord,
  test: boolean,
): { targetStatus: ApplicationStatus | null; clearPendingConfirmation: boolean } {
  if (kind === "application_confirmation") {
    if (!application.pendingConfirmation) throw new Error("Application 已经是确认投递状态");
    return { targetStatus: null, clearPendingConfirmation: true };
  }
  const targets: Record<string, ApplicationStatus> = {
    screening: "screening", interview_invite: "interviewing",
    interview_schedule: "interviewing",
    offer: "offer", rejection: "rejected",
  };
  // A written test is part of the screening, as in every other notice (mail-update-changes.ts).
  const onlyTest = test && targets[kind] === "interviewing";
  const targetStatus = onlyTest ? "screening" : targets[kind];
  if (!targetStatus) throw new Error("该邮件信号需要 Interview 专用 Proposal 或人工处理");
  if (application.status === targetStatus || onlyTest && application.status === "interviewing") throw new Error("Application 已处于目标状态");
  mailStatusPath(application.status, targetStatus);
  return { targetStatus, clearPendingConfirmation: false };
}

/** The same Application, no longer waiting for proof that it was submitted. */
export function confirmedApplicationUpdate(value: ApplicationRecord): ApplicationUpdateInput {
  return {
    jdId: value.jdId, resumeId: value.resumeId,
    ...(value.resumeContentHashSnapshot
      ? { resumeContentHashSnapshot: value.resumeContentHashSnapshot } : {}),
    companyName: value.companyName, roleName: value.roleName,
    deliveryMethod: value.deliveryMethod, targetUrl: value.targetUrl,
    appliedAt: value.appliedAt, pendingConfirmation: false,
    companyBusiness: value.companyBusiness, roleSummary: value.roleSummary,
    companyCulture: value.companyCulture, rejectionReason: value.rejectionReason,
  };
}
