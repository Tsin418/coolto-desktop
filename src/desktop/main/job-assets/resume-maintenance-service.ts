import { randomUUID } from "node:crypto";

import { appendDraftCheckpoint } from "../../../resume/draft/projection.js";
import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import type {
  ResumeCopyResult,
  ResumeDeleteProposal,
  ResumeTarget,
} from "../../shared/types/job-assets.js";
import type { ResumeDraftFileRepository } from "../resume-drafts/draft-file-repository.js";
import type { ResumeSyncStore } from "../resume-library/resume-sync-store.js";

const MAX_TITLE_LENGTH = 120;
interface StoredDelete { target: ResumeTarget; state: string }
const services = new WeakMap<ResumeSyncStore, ResumeMaintenanceService>();

/** One per signed-in store, so a deletion is confirmed where it was prepared. */
export function resumeMaintenanceFor(
  resumes: ResumeSyncStore,
  drafts: () => ResumeDraftFileRepository,
): ResumeMaintenanceService {
  const service = services.get(resumes) ?? new ResumeMaintenanceService(resumes, drafts());
  services.set(resumes, service);
  return service;
}

/**
 * What a person does to a resume as a whole. To them the saved resume and its local draft are
 * one thing, so a rename, copy or deletion always covers both.
 */
export class ResumeMaintenanceService {
  readonly #deletes = new Map<string, StoredDelete>();

  public constructor(
    private readonly resumes: ResumeSyncStore,
    private readonly drafts: ResumeDraftFileRepository,
  ) {}

  public async rename(input: ResumeTarget & { title: string }): Promise<void> {
    const title = checkedTitle(input.title);
    if (input.resumeId) await this.resumes.rename(input.resumeId, title);
    const { artifactId } = input;
    if (!artifactId) return;
    await this.drafts.withArtifactOperationLock(artifactId, async () => {
      const draft = await this.drafts.get(artifactId);
      await this.drafts.save({
        ...draft, title, titleEdited: true, updatedAt: new Date().toISOString(),
      });
    });
  }

  public async copy(input: ResumeTarget & { title: string }): Promise<ResumeCopyResult> {
    const title = checkedTitle(input.title);
    if (!input.artifactId) {
      if (!input.resumeId) throw new Error("简历不存在");
      return { resumeId: (await this.resumes.createCopy(input.resumeId, title)).id, artifactId: null };
    }
    const copy = copyDraft(await this.drafts.get(input.artifactId), title);
    await this.drafts.save(copy);
    return { resumeId: null, artifactId: copy.artifactId };
  }

  public async prepareDelete(target: ResumeTarget): Promise<ResumeDeleteProposal> {
    const state = await this.#state(target);
    const proposal = { id: randomUUID(), applications: this.#applications(target) };
    if (!proposal.applications) this.#deletes.set(proposal.id, { target, state });
    return proposal;
  }

  public async executeDelete(proposalId: string): Promise<void> {
    const stored = this.#deletes.get(proposalId);
    if (!stored) throw new Error("确认内容已失效，请重新检查");
    this.#deletes.delete(proposalId);
    const { target } = stored;
    if (this.#applications(target)) throw new Error("这份简历已用于投递，不能删除，可以改为归档");
    if (await this.#state(target) !== stored.state) throw new Error("简历已变化，请重新检查后再删除");
    // The draft first: if its file cannot be removed, the saved resume is still complete.
    if (target.artifactId) await this.drafts.delete(target.artifactId);
    if (target.resumeId) this.resumes.delete(target.resumeId);
  }

  #applications({ resumeId }: ResumeTarget): number {
    return resumeId ? this.resumes.applicationCount(resumeId) : 0;
  }

  async #state({ resumeId, artifactId }: ResumeTarget): Promise<string> {
    if (!resumeId && !artifactId) throw new Error("简历不存在");
    const draft = artifactId ? await this.drafts.get(artifactId) : undefined;
    const saved = resumeId ? await this.resumes.getResume(resumeId) : undefined;
    return JSON.stringify([saved?.updatedAt, draft?.updatedAt, draft?.workspace.revision]);
  }
}

/** Own identity throughout, or saving the copy would link and overwrite the original. */
function copyDraft(source: LocalResumeDraft, title: string): LocalResumeDraft {
  const now = new Date().toISOString();
  const { experienceSync, ...draft } = structuredClone(source);
  return appendDraftCheckpoint({
    ...draft,
    artifactId: randomUUID(),
    title,
    titleEdited: true,
    createdAt: now,
    workspace: { ...draft.workspace, candidateId: `resume-candidate-${randomUUID()}` },
    checkpoints: [],
    pendingChange: null,
    cloudLink: null,
    ...(experienceSync && experienceSync.status !== "pending_approval" ? { experienceSync } : {}),
  }, "generated", "", now);
}

function checkedTitle(value: string): string {
  const title = value.trim();
  if (!title) throw new Error("请填写简历名称");
  if (title.length > MAX_TITLE_LENGTH) throw new Error("简历名称不能超过 120 个字");
  return title;
}
