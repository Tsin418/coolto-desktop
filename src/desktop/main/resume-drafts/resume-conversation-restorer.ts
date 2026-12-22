import type {
  LocalResumeDraft,
  ResumeDraftArtifactReference,
} from "../../../resume/draft/types.js";
import type { ResumePublicationGateway } from
  "../../../resume/save/types.js";
import { localDraftContentHash } from
  "../../../resume/reuse/local-draft-source.js";
import { sourceStillSupportsDraft } from
  "../../../resume/source-additions.js";
import { sha256, stableStringify } from
  "../../../resume/stable-snapshot.js";
import {
  ResumeSourceSnapshotError,
  type ResumeSourceSnapshotBuilder,
} from "../../../resume/source-snapshot.js";
import type { ResumeWorkspaceStatus } from
  "../../../resume/workspace/types.js";
import type { ResumeWorkspace } from
  "../../../resume/workspace/types.js";
import { sameProfilePreference, type ResumeProfilePreferenceBinding } from
  "../../../resume/workspace/profile-preference-binding.js";
import type { ResumeWorkspaceStore } from
  "../../../resume/workspace/workspace-store.js";

const RESUMABLE_STATUSES = new Set<ResumeWorkspaceStatus>([
  "writing",
  "needs_revision",
  "layout_qualified",
  "needs_user_decision",
]);

export interface ResumeDraftReader {
  get(artifactId: string): Promise<Pick<LocalResumeDraft, "artifactId" | "workspace">>;
  getReusableDraft?(artifactId: string): Promise<LocalResumeDraft>;
}

export interface ResumeRestorationContext {
  workspaceStore: ResumeWorkspaceStore;
  artifactIdByCandidate: Map<string, string>;
  sourceBuilder?: ResumeSourceSnapshotBuilder;
  resumeReader?: Pick<ResumePublicationGateway, "getResume">;
  profilePreferenceContext?: () => Promise<ResumeProfilePreferenceBinding>;
}

export type ResumeRestorationReaders = Pick<
  ResumeRestorationContext,
  "sourceBuilder" | "resumeReader" | "profilePreferenceContext"
>;

const RESUME_SOURCES_CHANGED =
  "这份简历用到的个人信息、经历、岗位或参考简历已有改动，助手不能接着改它。" +
  "可以直接在预览里手动修改；或点输入框上方的 × 移除引用，再让助手重新生成一份。";

export async function restoreLatestInProgressResume(
  artifacts: readonly ResumeDraftArtifactReference[],
  drafts: ResumeDraftReader,
  context: ResumeRestorationContext,
): Promise<boolean> {
  const reference = [...artifacts].reverse().find((artifact) =>
    artifact.workspaceStatus !== undefined &&
    RESUMABLE_STATUSES.has(artifact.workspaceStatus)
  );
  if (!reference) return false;
  const draft = await drafts.get(reference.artifactId);
  if (!await resumeWorkspaceIsCurrent(draft.workspace, drafts, context)) {
    return false;
  }
  context.workspaceStore.restore(draft.workspace);
  context.artifactIdByCandidate.set(
    draft.workspace.candidateId,
    draft.artifactId,
  );
  return true;
}

export async function resumeWorkspaceIsCurrent(
  workspace: ResumeWorkspace,
  drafts: ResumeDraftReader,
  readers: ResumeRestorationReaders,
): Promise<boolean> {
  return matchesCurrentResumeState(workspace, drafts, readers);
}

export async function assertResumeWorkspaceCurrent(
  workspace: ResumeWorkspace,
  drafts: ResumeDraftReader,
  readers: ResumeRestorationReaders,
): Promise<void> {
  const current = await resumeWorkspaceIsCurrent(workspace, drafts, readers)
    .catch((error: unknown) => {
      if (isMissingSource(error)) return false;
      throw error;
    });
  if (!current) throw new Error(RESUME_SOURCES_CHANGED);
}

/** An archived, deleted or emptied source is a change like any other. */
function isMissingSource(error: unknown): boolean {
  return error instanceof ResumeSourceSnapshotError ||
    (error instanceof Error && /^(经历|JD) \S+ 不存在$/u.test(error.message));
}

async function matchesCurrentResumeState(
  workspace: ResumeWorkspace,
  drafts: ResumeDraftReader,
  context: ResumeRestorationReaders,
): Promise<boolean> {
  const source = workspace.sourceSnapshot;
  if (hasRereadableSource(source)) {
    if (!context.sourceBuilder) return false;
    const experienceIds = source.experiences.map((experience) => experience.id);
    const current = source.jd
      ? await context.sourceBuilder.build({
          jdId: source.jd.id,
          experienceIds,
          template: source.template,
        })
      : await context.sourceBuilder.buildGeneral({
          experienceIds,
          template: source.template,
        });
    if (!sourceStillSupportsDraft(source, current, workspace.supplementalEvidence ?? [])) return false;
  }
  if (!await matchesCurrentProfilePreference(workspace, context)) return false;
  return matchesCurrentResumeBase(workspace, drafts, context);
}

async function matchesCurrentProfilePreference(
  workspace: ResumeWorkspace,
  context: ResumeRestorationReaders,
): Promise<boolean> {
  const binding = workspace.profilePreferenceBinding;
  if (!binding) return true;
  if (!context.profilePreferenceContext) return false;
  return sameProfilePreference(binding, await context.profilePreferenceContext());
}

async function matchesCurrentResumeBase(
  workspace: ResumeWorkspace,
  drafts: ResumeDraftReader,
  context: ResumeRestorationReaders,
): Promise<boolean> {
  const base = workspace.reuseBase;
  if (!base) return true;
  if (base.kind === "composite") {
    return matchesCompositeResumeBase(base, drafts, context);
  }
  if ((base.kind ?? "cloud") === "cloud") {
    if (!context.resumeReader) return false;
    const current = await context.resumeReader.getResume(base.resumeId);
    return current.contentHash === base.contentHash;
  }
  if (!drafts.getReusableDraft) return false;
  const current = await drafts.getReusableDraft(base.resumeId);
  return localDraftContentHash(current) === base.contentHash;
}

async function matchesCompositeResumeBase(
  base: NonNullable<ResumeWorkspace["reuseBase"]>,
  drafts: ResumeDraftReader,
  context: ResumeRestorationReaders,
): Promise<boolean> {
  if (!base.sources?.length) return false;
  const currentSources: Array<Record<string, string>> = [];
  for (const source of base.sources) {
    const current = source.kind === "cloud"
      ? await readCloudResumeSource(source.sourceId, context)
      : await readLocalResumeSource(source.sourceId, drafts);
    if (!current) return false;
    currentSources.push({
      ...source,
      updatedAt: current.updatedAt,
      contentHash: current.contentHash,
    });
  }
  return sha256(stableStringify(currentSources)) === base.contentHash;
}

async function readCloudResumeSource(
  sourceId: string,
  context: ResumeRestorationReaders,
): Promise<{ contentHash: string; updatedAt: string } | undefined> {
  if (!context.resumeReader) return undefined;
  const resume = await context.resumeReader.getResume(sourceId);
  return { contentHash: resume.contentHash, updatedAt: resume.updatedAt };
}

async function readLocalResumeSource(
  sourceId: string,
  drafts: ResumeDraftReader,
): Promise<{ contentHash: string; updatedAt: string } | undefined> {
  if (!drafts.getReusableDraft) return undefined;
  const draft = await drafts.getReusableDraft(sourceId);
  return {
    contentHash: localDraftContentHash(draft),
    updatedAt: draft.updatedAt,
  };
}

function hasRereadableSource(
  source: ResumeWorkspace["sourceSnapshot"],
): boolean {
  return Boolean(
    source &&
    source.template &&
    Array.isArray(source.experiences) &&
    (!source.jd || typeof source.jd.id === "string"),
  );
}
