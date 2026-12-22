import type { ResumeContactField } from "../../../resume/contracts/profile-contact.js";
import { ResumeManualEditor } from "../../../resume/draft/manual-editor.js";
import { appendDraftCheckpoint, updateDraftWorkspace, withFirstVersion } from
  "../../../resume/draft/projection.js";
import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import { resumeSourceChanges, unavailableExperience } from "../../../resume/source-changes.js";
import { ResumeSourceSnapshotError, type ResumeSourceSnapshotBuilder } from
  "../../../resume/source-snapshot.js";
import type { ResumeSourceSnapshot } from "../../../resume/source-types.js";
import type { ResumeCompiler } from "../../../resume/workspace/compiler-port.js";
import type { ResumeProfilePreferenceBinding } from
  "../../../resume/workspace/profile-preference-binding.js";
import type { ResumeDraftService } from "./resume-draft-service.js";

export const CONTACT_UPDATED_LABEL = "更新个人信息";

export type CurrentResumeDraft =
  | { draft: LocalResumeDraft; contactUpdated: boolean }
  /** Facts of the draft changed: one sentence for each. */
  | { changes: string[] }
  | { missingContact: ResumeContactField[] };

interface Readers {
  sourceBuilder: ResumeSourceSnapshotBuilder;
  resumeCompiler: ResumeCompiler;
  profilePreferenceContext(): Promise<ResumeProfilePreferenceBinding>;
}

/**
 * The draft as the assistant may edit it today. New contact data becomes a revision of its own,
 * preferences count as they are now, and only changed facts stop the edit.
 */
export function draftWithCurrentSources(
  artifactId: string,
  drafts: ResumeDraftService,
  readers: Readers,
): Promise<CurrentResumeDraft> {
  return drafts.withArtifactOperationLock(artifactId, async () => {
    const draft = await drafts.get(artifactId);
    const { workspace } = draft;
    const saved = workspace.sourceSnapshot;
    let current: ResumeSourceSnapshot;
    try {
      current = await currentSources(saved, readers.sourceBuilder);
    } catch (error) {
      if (error instanceof ResumeSourceSnapshotError && error.code === "missing_required_profile_fields") {
        return { missingContact: (await readers.sourceBuilder.missingPrerequisites()).contact };
      }
      const gone = saved.experiences.find((experience) => isUnavailable(error, experience.id));
      if (gone) return { changes: [unavailableExperience(gone)] };
      throw error;
    }
    const changes = resumeSourceChanges(saved, current, workspace.supplementalEvidence ?? []);
    if (changes.length) return { changes };
    const editor = new ResumeManualEditor(readers.resumeCompiler);
    const bound = await editor.setProfile(!workspace.profilePreferenceBinding ? workspace : {
      ...workspace, profilePreferenceBinding: await readers.profilePreferenceContext(),
    }, current.profile);
    if (bound.revision === workspace.revision) {
      return { draft: { ...draft, workspace: bound }, contactUpdated: false };
    }
    const updated = updateDraftWorkspace(withFirstVersion(draft), draft.conversationIds[0]!, bound);
    const pending = draft.pendingChange;
    // Rejecting the undecided change must not bring the old phone number back.
    const next = pending
      ? { ...updated, pendingChange: { ...pending, proposed: bound,
        base: await editor.setProfile(pending.base, current.profile) } }
      : appendDraftCheckpoint(updated, "manual_edit", CONTACT_UPDATED_LABEL);
    await drafts.save(next);
    return { draft: next, contactUpdated: true };
  });
}

/** A job that was deleted since then changes no fact; the draft keeps its copy of it. */
async function currentSources(
  saved: ResumeSourceSnapshot,
  builder: ResumeSourceSnapshotBuilder,
): Promise<ResumeSourceSnapshot> {
  const input = {
    experienceIds: saved.experiences.map((experience) => experience.id),
    template: saved.template,
  };
  const { jd } = saved;
  if (!jd) return builder.buildGeneral(input);
  return builder.build({ jdId: jd.id, ...input }).catch((error: unknown) => {
    if (isUnavailable(error, jd.id)) return builder.buildGeneral(input);
    throw error;
  });
}

function isUnavailable(error: unknown, id: string): boolean {
  return error instanceof Error && error.message.includes(id) &&
    (error instanceof ResumeSourceSnapshotError || /^(经历|JD) \S+ 不存在$/u.test(error.message));
}
