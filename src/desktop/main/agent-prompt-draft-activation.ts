import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { readProfilePreferenceBinding } from "./agent-runtime-context-loader.js";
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
      profilePreferenceContext: () => readProfilePreferenceBinding(context),
    },
  );
  // The saved draft is what the user sees. The copy of the previous run may be behind it (edit by
  // hand, rejected change, restored version) or ahead of it (a run that ended without new text).
  const workspace = context.workspaceStore.restore(draft.workspace);
  context.artifactIdByCandidate.set(
    workspace.candidateId,
    draft.artifactId,
  );
  return { ...draft, workspace };
}
