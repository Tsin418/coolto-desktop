import type { ResumeWorkspace } from "../../../resume/workspace/types.js";
import {
  appendDraftCheckpoint,
  createLocalResumeDraft,
  summarizeDraft,
  updateDraftWorkspace,
  withFirstVersion,
} from "../../../resume/draft/projection.js";
import type {
  LocalResumeDraft,
  ResumeDraftArtifactReference,
  ResumeDraftCheckpointReason,
  ResumeDraftExperienceSyncState,
  ResumeDraftSummary,
} from "../../../resume/draft/types.js";
import { resumeGenerationReadiness } from "../../../resume/workspace/generation-readiness.js";
import { ResumeDraftFileRepository } from "./draft-file-repository.js";
import {
  draftChangedError,
  draftHead,
  sameDraftHead,
  type ResumeDraftHead,
} from "./draft-content.js";
import {
  applyDraftChangeProposal,
  type ResumeDraftChangeProposal,
} from "./draft-proposal.js";

export class ResumeDraftService {
  /** Head of each draft as this service last wrote it for the agent (sync or proposal). */
  readonly #agentHeads = new Map<string, ResumeDraftHead>();

  public constructor(
    private readonly ownerId: string,
    private readonly repository: ResumeDraftFileRepository,
  ) {}

  public async list(): Promise<ResumeDraftSummary[]> {
    return (await this.repository.list()).map(summarizeDraft);
  }

  public listReusableDrafts(): Promise<LocalResumeDraft[]> {
    return this.repository.list();
  }

  public getReusableDraft(artifactId: string): Promise<LocalResumeDraft> {
    return this.repository.get(artifactId);
  }

  public get(artifactId: string): Promise<LocalResumeDraft> {
    return this.repository.get(artifactId);
  }

  public async save(draft: LocalResumeDraft): Promise<void> {
    await this.repository.save(draft);
  }
  public withArtifactOperationLock<T>(
    artifactId: string | undefined,
    task: () => Promise<T>,
  ): Promise<T> {
    return this.repository.withArtifactOperationLock(artifactId, task);
  }

  public linkConversation(artifactId: string, conversationId: string): Promise<LocalResumeDraft> {
    // Locked like agent edits, so this copy never overwrites an AI change proposed meanwhile.
    return this.repository.withArtifactOperationLock(artifactId, async () => {
      const draft = await this.repository.get(artifactId);
      if (draft.conversationIds.includes(conversationId)) return draft;
      const linked: LocalResumeDraft = {
        ...structuredClone(draft),
        conversationIds: [...draft.conversationIds, conversationId],
      };
      await this.repository.save(linked);
      return linked;
    });
  }

  public async syncWorkspace(input: {
    conversationId: string;
    workspace: ResumeWorkspace;
    artifactId?: string;
    /** Head the workspace was derived from; defaults to this service's last agent write. */
    base?: ResumeDraftHead;
  }): Promise<{ draft: LocalResumeDraft; created: boolean }> {
    const existing = input.artifactId
      ? await this.repository.get(input.artifactId)
      : (await this.repository.list()).find(
          (draft) =>
            draft.workspace.candidateId === input.workspace.candidateId,
        );
    const draft = existing
      ? updateDraftWorkspace(
          existing,
          input.conversationId,
          input.workspace,
        )
      : createLocalResumeDraft({
          ownerId: this.ownerId,
          conversationId: input.conversationId,
          workspace: input.workspace,
        });
    const expectedHead = existing ? this.agentBase(existing, input) : undefined;
    await this.repository.save(draft, expectedHead ? { expectedHead } : {});
    this.#agentHeads.set(draft.artifactId, draftHead(input.workspace));
    const saved = resumeGenerationReadiness(input.workspace).ready
      ? await this.ensureGeneratedCheckpoint(draft.artifactId)
      : draft;
    return { draft: saved, created: !existing };
  }

  public async ensureGeneratedCheckpoint(
    artifactId: string,
  ): Promise<LocalResumeDraft> {
    const current = await this.repository.get(artifactId);
    const latest = current.checkpoints.at(-1);
    if (
      latest?.reason === "generated" &&
      latest.workspace.revision === current.workspace.revision
    ) {
      return current;
    }
    return this.checkpoint(artifactId, "generated", "完成生成");
  }

  public async checkpoint(
    artifactId: string,
    reason: ResumeDraftCheckpointReason,
    label: string,
  ): Promise<LocalResumeDraft> {
    const draft = appendDraftCheckpoint(
      await this.repository.get(artifactId),
      reason,
      label,
    );
    await this.repository.save(draft);
    return draft;
  }

  public proposeChange(input: ResumeDraftChangeProposal): Promise<LocalResumeDraft> {
    // Locked here too: the end-of-run proposal runs outside syncLatestWorkspace's lock.
    return this.repository.withArtifactOperationLock(input.artifactId, async () => {
      const draft = await this.repository.get(input.artifactId);
      const updated = applyDraftChangeProposal(draft, input);
      if (updated === draft) return draft;
      await this.repository.save(updated, { expectedHead: draftHead(draft.workspace) });
      this.#agentHeads.set(updated.artifactId, draftHead(updated.workspace));
      return updated;
    });
  }

  public async acceptPendingChange(
    artifactId: string,
  ): Promise<LocalResumeDraft> {
    const draft = await this.repository.get(artifactId);
    if (!draft.pendingChange) throw new Error("当前没有待接受的 AI 修改");
    const accepted: LocalResumeDraft = {
      ...withFirstVersion({ ...draft, workspace: draft.pendingChange.base }),
      updatedAt: new Date().toISOString(),
      workspace: structuredClone(draft.pendingChange.proposed),
      pendingChange: null,
    };
    await this.repository.save(accepted);
    return this.checkpoint(
      artifactId,
      "ai_change_accepted",
      "接受 AI 修改",
    );
  }

  public async rejectPendingChange(
    artifactId: string,
  ): Promise<LocalResumeDraft> {
    const draft = await this.repository.get(artifactId);
    if (!draft.pendingChange) throw new Error("当前没有待拒绝的 AI 修改");
    const rejected: LocalResumeDraft = {
      ...draft,
      updatedAt: new Date().toISOString(),
      workspace: structuredClone(draft.pendingChange.base),
      pendingChange: null,
    };
    await this.repository.save(rejected);
    return rejected;
  }

  public markExperienceSync(
    artifactId: string,
    state: ResumeDraftExperienceSyncState,
  ): Promise<LocalResumeDraft> {
    // Locked: this read-modify-write would otherwise drop a checkpoint, cloud link or
    // conversation link written at the same revision while it was reading.
    return this.repository.withArtifactOperationLock(artifactId, async () => {
      const draft = await this.repository.get(artifactId);
      const updated: LocalResumeDraft = {
        ...draft,
        updatedAt: new Date().toISOString(),
        experienceSync: structuredClone(state),
      };
      await this.repository.save(updated);
      return updated;
    });
  }

  public artifactReference(draft: LocalResumeDraft): ResumeDraftArtifactReference {
    const checkpoint = draft.checkpoints.at(-1);
    const readiness = resumeGenerationReadiness(draft.workspace);
    return {
      artifactId: draft.artifactId,
      checkpointId: checkpoint?.id ?? null,
      title: draft.title,
      createdAt: draft.createdAt,
      revision: draft.workspace.revision,
      workspaceStatus: draft.workspace.status,
      generationReady: readiness.ready,
      pageCount: draft.workspace.compileResult.pageCount,
      usageRatio: draft.workspace.compileResult.usageRatio,
      blockerCodes: readiness.blockers.map((blocker) => blocker.code),
    };
  }

  public async clearAll(): Promise<void> {
    await this.repository.clearAll();
    this.#agentHeads.clear();
  }

  /**
   * The head an agent sync must still find on disk. Without one recorded this session (e.g.
   * after a restart) the head on disk is the base, but the same revision with other content
   * is a manual edit the agent never saw.
   */
  private agentBase(
    existing: LocalResumeDraft,
    input: { workspace: ResumeWorkspace; base?: ResumeDraftHead },
  ): ResumeDraftHead {
    const known = input.base ?? this.#agentHeads.get(existing.artifactId);
    if (known) return known;
    const current = draftHead(existing.workspace);
    const incoming = draftHead(input.workspace);
    if (current.revision === incoming.revision && !sameDraftHead(current, incoming)) {
      throw draftChangedError(current.revision);
    }
    return current;
  }
}
