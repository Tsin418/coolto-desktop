import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import { uuidV7 } from "../../../agent-task/uuid-v7.js";
import type { InboxInterviewProposalView } from "../../../inbox-signals/inbox-action-types.js";
import { assertNewInterview } from "../../../inbox-signals/mail-tracker-rules.js";
import { matchNotes, suspicionNotes } from "../../../inbox-signals/mail-update-notes.js";
import { signalInterviewNotes, signalMailText } from "../../../inbox-signals/signal-interview-check.js";
import type { InterviewInput, InterviewRound } from "../../../tracker/child-types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import { validateInterview } from "../tracker/interview-sync-mapping.js";
import { assertUnchanged } from "../tracker/tracker-proposal-preview.js";

interface StoredProposal {
  view: InboxInterviewProposalView;
  result: InterviewRound | null;
}

export class InboxSignalInterviewService {
  readonly #proposals = new Map<string, StoredProposal>();
  readonly #disputed = new Set<string>();
  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly applications: ApplicationSyncStore,
    private readonly interviews: InterviewSyncStore,
    private readonly interviewProposals: InterviewProposalService,
  ) {}

  public async prepare(input: {
    signalId: string; mutation: "create" | "update";
    interviewId?: string | null; value: InterviewInput;
  }): Promise<InboxInterviewProposalView> {
    const task = await this.#runningTask();
    const signal = await this.harness.signals.get(task.id, input.signalId);
    const active = await this.harness.grants.getActive(task.id);
    const directions = active.grant?.connectorPolicy?.scheduleMailDirections;
    if (!active.grant || active.revocation ||
        active.grant.connectorPolicy?.appSchedule !== true ||
        !Array.isArray(directions) || !directions.includes(signal.direction)) {
      throw new Error("DelegationGrant 未授权该收/发件方向写入 App 日程");
    }
    if (!signal.applicationId) throw new Error("邮件信号尚未可靠关联 Application");
    const application = await this.applications.getApplication(signal.applicationId);
    const test = input.value.interviewType === "assessment" && application.status === "screening";
    if (application.status !== "interviewing" && !test) {
      throw new Error("请先确认 Application 已进入 interviewing（笔试或测评为 screening），再准备 Interview Proposal");
    }
    assertMutation(signal.kind, input.mutation, input.interviewId);
    const current = input.mutation === "update"
      ? await this.interviews.get(input.interviewId!) : null;
    if (current && current.applicationId !== application.id) {
      throw new Error("InterviewRound 不属于邮件关联的 Application");
    }
    const next = validateInterview(keepOmittedFields(input.value, current), current?.timezone);
    if (input.mutation === "create" && (!next.scheduledAt || !next.timezone.trim())) {
      throw new Error("面试邀请缺少完整时间或时区，必须先询问用户");
    }
    if (input.mutation === "create") {
      assertNewInterview(await this.interviews.list(application.id), next);
    }
    const mail = await signalMailText(this.harness, signal);
    const notes = mail === null ? ["not_compared" as const] : [...new Set([
      ...matchNotes([mail], application, (await this.applications.listApplications({ limit: 200 })).items),
      ...signalInterviewNotes({ mail, current, next, disputed: this.#disputed }), ...suspicionNotes([mail]),
    ])];
    const view: InboxInterviewProposalView = {
      id: uuidV7(), taskId: task.id, signalId: signal.id,
      signalContentHash: signal.contentHash, applicationId: application.id,
      companyName: application.companyName, roleName: application.roleName,
      subject: signal.subject, sender: signal.sender,
      confidence: signal.confidence, evidenceQuotes: signal.evidenceQuotes,
      mutation: input.mutation, interviewId: current?.id ?? null,
      current, next: structuredClone(next), notes, preparedAt: new Date().toISOString(),
    };
    this.#proposals.set(view.id, { view: structuredClone(view), result: null });
    await this.harness.signals.markStatus(task.id, signal.id, signal.contentHash, "proposed");
    return structuredClone(view);
  }

  public async execute(proposalId: string): Promise<InterviewRound> {
    const stored = this.#proposals.get(proposalId);
    if (!stored) throw new Error("Inbox Interview Proposal 不存在或已失效");
    if (stored.result) return structuredClone(stored.result);
    const view = stored.view;
    const signal = await this.harness.signals.get(view.taskId, view.signalId);
    if (signal.contentHash !== view.signalContentHash) {
      throw new Error("ExternalSignal 已变化，请重新检查");
    }
    const child = view.mutation === "create"
      ? await this.interviewProposals.prepareCreate(view.applicationId, view.next)
      : await this.#prepareUnchangedUpdate(view);
    const result = await this.interviewProposals.execute(child.id);
    if (!("applicationId" in result)) throw new Error("Interview Proposal 意外返回删除结果");
    await this.harness.signals.markStatus(
      view.taskId, signal.id, signal.contentHash, "applied",
    );
    stored.result = structuredClone(result);
    return result;
  }

  /** The card was approved against `view.current`; a record edited since then must be re-checked. */
  async #prepareUnchangedUpdate(view: InboxInterviewProposalView) {
    if (!view.current || !view.interviewId) throw new Error("interview_change 必须指定原 InterviewRound");
    assertUnchanged(view.current, await this.interviews.get(view.interviewId));
    const child = await this.interviewProposals.prepareUpdate(view.interviewId, view.next);
    // The child re-reads the record (and re-checks it on execute); it must be the one the card showed.
    if (!child.current) throw new Error("Interview Proposal 缺少当前记录");
    assertUnchanged(view.current, child.current);
    return child;
  }

  async #runningTask() {
    const task = await this.harness.tasks.findRunningByConversation(this.conversationId);
    if (!task?.activeRunId) throw new Error("Inbox Interview Proposal 需要 running AgentTask");
    return task;
  }

}

/** A mail change only carries what it mentions; fields it omits keep the current round's values. */
function keepOmittedFields(value: InterviewInput, current: InterviewRound | null): InterviewInput {
  if (!current) return value;
  return {
    ...value,
    scheduledAt: value.scheduledAt === undefined ? current.scheduledAt : value.scheduledAt,
    durationMinutes: value.durationMinutes === undefined
      ? current.durationMinutes : value.durationMinutes,
    locationOrLink: value.locationOrLink === undefined
      ? current.locationOrLink : value.locationOrLink,
    interviewer: value.interviewer === undefined ? current.interviewer : value.interviewer,
  };
}

function assertMutation(
  kind: string,
  mutation: "create" | "update",
  interviewId?: string | null,
): void {
  if (mutation === "create" &&
      kind !== "interview_invite" && kind !== "interview_schedule") {
    throw new Error("只有 interview_invite/interview_schedule 可以创建 InterviewRound");
  }
  if (mutation === "update" && (kind !== "interview_change" || !interviewId)) {
    throw new Error("interview_change 必须指定原 InterviewRound");
  }
}
