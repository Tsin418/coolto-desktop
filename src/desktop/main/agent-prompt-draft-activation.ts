import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { readProfilePreferenceBinding } from "./agent-runtime-context-loader.js";
import { draftWithCurrentSources } from "./resume-drafts/draft-source-refresh.js";
import type { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import { resumeSourceJd } from "../../resume/source-strategy.js";

/**
 * Loads the local draft a message refers to into the workspace the agent edits. Undefined when
 * the user has to act first; the card at the end of the run then says on what.
 */
export async function activateReferencedDraft(
  context: ConversationAgentContext,
  resumeDrafts: ResumeDraftService,
  artifactId: string,
) {
  const current = await draftWithCurrentSources(artifactId, resumeDrafts, {
    sourceBuilder: context.sourceBuilder,
    resumeCompiler: context.resumeCompiler,
    profilePreferenceContext: () => readProfilePreferenceBinding(context),
  });
  if (!("draft" in current)) {
    const { sourceSnapshot, structure } = (await resumeDrafts.get(artifactId)).workspace;
    const jd = "changes" in current ? resumeSourceJd(sourceSnapshot) : undefined;
    context.blockedDraft = {
      artifactId, ...current, language: structure.language === "en-US" ? "en-US" : "zh-CN",
      ...(jd ? { jd: { jdId: jd.id, title: jd.title } } : {}),
    };
    return undefined;
  }
  const { draft, contactUpdated } = current;
  // The saved draft is what the user sees. The copy of the previous run may be behind it (edit by
  // hand, rejected change, restored version) or ahead of it (a run that ended without new text).
  const workspace = context.workspaceStore.restore(draft.workspace);
  context.artifactIdByCandidate.set(workspace.candidateId, draft.artifactId);
  return { ...draft, workspace, contactUpdated };
}
