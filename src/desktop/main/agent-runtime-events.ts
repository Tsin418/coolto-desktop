import type { WebContents } from "electron";
import { JD_SAVE_ACTION_TYPE } from "../../jd/approval-draft.js";
import { createMatchEmitter } from "./match-emitter.js";
import type { DesktopAgentEvent, JdArtifactData } from "../shared/types.js";
import { pendingJdArtifacts } from "./conversation-artifact-jd.js";
import type { SavedJob } from "./jd-continuation.js";
import { ApprovalResultRecorder } from "./conversation-artifact-approval-result.js";
import { ConversationStore } from "./conversation-store.js";
import { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { parseExperienceImportResult } from "../../import/result-artifact.js";
import { ResumeGenerationTraceStore } from "../../resume/performance/generation-trace-store.js";
import { traceStopReason, traceToolMetadata } from "./agent-runtime-trace.js";
import { shouldPublishResumeWorkspace } from "./resume-drafts/draft-publication.js";
import { rendererSafeErrorMessage, rendererSafeEventText } from "./ipc-error-sanitizer.js";
import { syncDraftSupplementalMaterial } from
  "./resume-drafts/resume-experience-sync-service.js";
import { versionToPublish } from "./resume-polish-run.js";
import { runToolWork } from "./resume-run-feedback.js";
import { guardStopHandled } from
  "../../resume/strategy/tailored-fallback.js";
import type { ExperienceMaterialCommitter } from
  "../../experience/material-ingestion-types.js";
export class AgentRuntimeEvents {
  private readonly jdCards = new Map<string, JdArtifactData[]>();
  private readonly approvalResults = new ApprovalResultRecorder(
    (conversationId, result) => this.store.addApprovalResult(conversationId, result),
    (conversationId) => this.store.noteAcceptedCard(conversationId));

  public constructor(
    private readonly target: WebContents,
    private readonly store: ConversationStore,
    private readonly resumeDrafts: ResumeDraftService,
    private readonly traces: ResumeGenerationTraceStore,
    private readonly materialCommitter: ExperienceMaterialCommitter,
  ) {}
  public subscribe(
    conversationId: string,
    context: ConversationAgentContext,
  ): void {
    const emitMatchReport = createMatchEmitter(this.target, context.matchReportStore, this.store);
    context.agent.subscribe(async (event) => {
      if (event.type === "model.started") {
        this.traces.recordModelStarted(conversationId);
        return;
      }
      if (event.type === "model.completed") {
        this.traces.recordModelCompleted(
          conversationId,
          event.isError ? "error" : "success",
          event.usage,
        );
        return;
      }
      if (event.type === "run.failed") {
        const stopReason = context.agent.runGuardStopReason;
        if (stopReason && guardStopHandled(context.workspaceStore.latest(), stopReason,
          runToolWork(context.agent.getMessages()) === "resume")) return;
        this.traces.recordModelCompleted(conversationId, "error");
        this.traces.recordStopReason(
          conversationId,
          traceStopReason(event.message, event.governorStopReason),
        );
      }
      if (event.type === "tool.started") {
        this.traces.recordToolStarted(conversationId, event.callId, event.name);
      }
      if (event.type === "tool.completed") {
        this.traces.recordTool(
          conversationId,
          event.callId,
          event.name,
          event.isError ? "error" : "success",
          traceToolMetadata(event.progress, event.error),
        );
      }
      if (
        event.type === "tool.completed" &&
        isResumeWorkspaceTool(event.name) &&
        !event.isError &&
        shouldPublishLatestWorkspace(context)
      ) {
        const workspace = context.workspaceStore.latest();
        this.emit(conversationId, {
          type: "resume.draft.saving",
          replacePreview: event.name === "create_resume_workspace" && Boolean(
            workspace && !context.artifactIdByCandidate.has(workspace.candidateId),
          ),
        });
        try {
          await this.syncLatestWorkspace(conversationId, context);
        } catch (error: unknown) {
          this.emit(conversationId, {
            type: "resume.draft.save-failed",
            message: rendererSafeErrorMessage(error),
          });
          throw error;
        }
      }
      // Not every card comes from a tool: the host shows the next job, and one after a restart.
      if (event.type === "approval.required" && event.request.actionType === JD_SAVE_ACTION_TYPE) {
        this.emitJdProposal(conversationId, context);
      }
      if (
        event.type === "tool.completed" &&
        event.name === "prepare_match_analysis" &&
        !event.isError
      ) {
        await emitMatchReport(conversationId);
      }
      if (event.type === "approval.completed") {
        const result = parseExperienceImportResult(event.details);
        if (result) {
          await this.store.addExperienceImportResult(conversationId, result);
        }
      }
      if (!this.target.isDestroyed()) {
        this.target.send("agent:event", {
          conversationId,
          event: rendererSafeEventText(event as DesktopAgentEvent),
        });
      }
      const result = await this.approvalResults.record(conversationId, event as DesktopAgentEvent);
      if (result) this.emit(conversationId, { type: "approval.result", data: result });
    });
  }
  /** The job is saved already, so a refused write only costs its card after a relaunch. */
  public async emitJdSaved(conversationId: string, approvalRequestId: string, saved: readonly SavedJob[]): Promise<void> {
    const cards = this.jdCards.get(approvalRequestId) ?? [];
    this.jdCards.delete(approvalRequestId);
    for (const { jdId, proposalId } of saved) {
      const card = cards.find((item) => !proposalId || item.proposalId === proposalId);
      // Several jobs share the card with the ticks, so each gets its own card only now.
      if (card && proposalId) this.emit(conversationId, { type: "jd.proposal.created", data: { ...card, status: "saved", jdId } });
      else this.emit(conversationId, { type: "jd.saved", approvalRequestId, jdId });
      if (card) await this.store.addSavedJd(conversationId, { ...card, status: "saved", jdId }).catch(() => undefined);
    }
  }
  public emitWaiting(conversationId: string): void {
    this.emit(conversationId, { type: "run.waiting" });
  }
  public emitAssistantNotice(
    conversationId: string,
    text: string,
    timestamp: number,
  ): void {
    this.emit(conversationId, {
      type: "assistant.notice",
      message: {
        id: `assistant-notice-${timestamp}`,
        role: "assistant",
        content: text,
        createdAt: new Date(timestamp).toISOString(),
      },
    });
  }
  public async syncLatestWorkspace(
    conversationId: string,
    context: ConversationAgentContext,
  ): Promise<void> {
    return this.resumeDrafts.withArtifactOperationLock(context.activeEdit?.artifactId, async () => { const workspace = versionToPublish(context);
    const editing = context.activeEdit;
    if (!workspace) {
      if (editing) this.showDraft(conversationId, editing.artifactId);
      return;
    }
    let draft: Awaited<ReturnType<ResumeDraftService["get"]>>;
    if (editing) {
      draft = await this.resumeDrafts.proposeChange({
        artifactId: editing.artifactId,
        base: editing.base,
        proposed: workspace,
        summary: editing.summary,
      });
    } else {
      const artifactId = context.artifactIdByCandidate.get(workspace.candidateId);
      const synced = await this.resumeDrafts.syncWorkspace({
        conversationId, workspace, ...(artifactId ? { artifactId } : {}),
      });
      context.artifactIdByCandidate.set(workspace.candidateId, synced.draft.artifactId);
      draft = synced.draft;
    }
    const draftWithSync = await syncDraftSupplementalMaterial({ draft, drafts: this.resumeDrafts, committer: this.materialCommitter })
      .catch(() => draft);
    if (!editing) {
      await this.store.addResumeArtifact(
        conversationId, this.resumeDrafts.artifactReference(draftWithSync),
      );
    }
    this.showDraft(conversationId, draftWithSync.artifactId);
    this.traces.recordDraftSaved(conversationId);
    if (workspace.status === "ready_for_approval") {
      this.traces.recordQualifiedPreviewDelivered(conversationId);
    }
    });
  }
  private emitJdProposal(conversationId: string, context: ConversationAgentContext): void {
    const [data, ...others] = pendingJdArtifacts(context);
    if (!data) return;
    this.jdCards.set(data.approvalRequestId, [data, ...others]);
    if (!others.length) this.emit(conversationId, { type: "jd.proposal.created", data });
  }

  public showDraft(conversationId: string, artifactId: string): void {
    this.emit(conversationId, {
      type: "resume.draft.updated",
      artifactId,
    });
  }

  private emit(conversationId: string, event: DesktopAgentEvent): void {
    if (!this.target.isDestroyed()) {
      this.target.send("agent:event", { conversationId, event });
    }
  }
}
function shouldPublishLatestWorkspace(context: ConversationAgentContext): boolean {
  const workspace = context.workspaceStore.latest();
  return shouldPublishResumeWorkspace(
    workspace,
    workspace
      ? context.artifactIdByCandidate.has(workspace.candidateId)
      : false,
  );
}
function isResumeWorkspaceTool(name: string): boolean {
  return [
    "create_resume_workspace",
    "apply_resume_content",
    "add_resume_material",
    "confirm_no_resume_material",
    "pause_resume_for_material",
    "decline_resume_material",
  ].includes(name);
}
