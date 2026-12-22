import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { prepareResumeWorkspaceRecovery } from "./resume-continuation.js";
import { assertResumeWorkspaceCurrent } from
  "./resume-drafts/resume-conversation-restorer.js";
import type { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";

/** Loads the local draft a message refers to into the workspace the agent edits. */
export async function activateReferencedDraft(
  context: ConversationAgentContext,
  resumeDrafts: ResumeDraftService,
  artifactId: string,
) {
  const draft = await resumeDrafts.get(artifactId);
  await assertResumeWorkspaceCurrent(
    draft.workspace,
    resumeDrafts,
    {
      sourceBuilder: context.sourceBuilder,
      resumeReader: context.resumeReader,
      profilePreferenceContext: async () => {
        const refresh = context.refreshProfilePreferenceContext;
        if (!refresh) throw new Error("Profile/Preference context unavailable");
        const authority = await refresh();
        return {
          targetFingerprint: authority.targetFingerprint,
          profileEntityVersion: authority.profileVersion,
          preferenceResolutionHash: authority.resolutionHash,
          explainability: {
            appliedKeys: authority.resolution.applied.map((item) => item.key),
            overriddenCount: authority.resolution.overridden.length,
            conflictCount: authority.resolution.conflicts.length,
          },
        };
      },
    },
  );
  const workspace = prepareResumeWorkspaceRecovery(
    context.workspaceStore.latest(),
    draft.workspace,
  );
  context.workspaceStore.restore(workspace);
  context.artifactIdByCandidate.set(
    workspace.candidateId,
    draft.artifactId,
  );
  return { ...draft, workspace };
}
