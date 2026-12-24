import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { HeldSubmission } from "../../../agent-task/submission-user-decisions.js";
import type {
  HeldSubmissionDecision, HeldSubmissionResult, HeldSubmissionView,
} from "../../shared/types/agent-submissions.js";
import type { ApplicationProposalService } from "../application-library/application-proposal-service.js";
import { syncReceiptToTracker, type ApplicationRecords } from "./submission-tracker-sync.js";

/** The user's own answer for a held submission; works with or without its task. */
export class SubmissionUserResolution {
  public constructor(
    private readonly harness: AgentHarnessServices,
    private readonly proposals: ApplicationProposalService,
    private readonly records: ApplicationRecords,
    private readonly cleanupTask: (taskId: string) => Promise<void>,
  ) {}

  public async list(): Promise<HeldSubmissionView[]> {
    return (await this.harness.submissionDecisions.listHeld()).map(toView);
  }

  public async resolve(
    intentId: string, decision: HeldSubmissionDecision,
  ): Promise<HeldSubmissionResult> {
    const at = new Date().toISOString();
    const decisions = this.harness.submissionDecisions;
    if (decision === "not_submitted") {
      const receipt = await decisions.closeAsNotSubmitted(intentId, at);
      await this.cleanupTask(receipt.taskId).catch(() => undefined);
      return { applicationId: null };
    }
    const { intent, receipt } = await decisions.confirmSubmitted(intentId, at);
    const synced = await syncReceiptToTracker({
      submissions: this.harness.submissions, proposals: this.proposals, records: this.records,
    }, intent, receipt.id);
    await this.cleanupTask(intent.taskId).catch(() => undefined);
    return { applicationId: synced.applicationId };
  }
}

function toView({ intent, receipt }: HeldSubmission): HeldSubmissionView {
  return {
    id: intent.id, jdId: intent.jdId, company: intent.company, role: intent.role,
    resumeTitle: intent.resumeTitle, targetUrl: intent.targetUrl,
    tabId: intent.tabId, startedAt: intent.startedAt!,
    state: receipt?.status === "confirmed" || receipt?.userConfirmedAt ? "not_recorded"
      : intent.submitBy === "user" ? "user_submits" : "site_unclear",
  };
}
