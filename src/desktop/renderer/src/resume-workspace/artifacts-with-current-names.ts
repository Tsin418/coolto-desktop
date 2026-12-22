import type { ResumeDraftArtifactReference, ResumeDraftSummary } from "../../../../resume/draft/types.js";

/** A chat keeps the name a resume had when it was written there; the card shows the name of today. */
export function artifactsWithCurrentNames(
  artifacts: readonly ResumeDraftArtifactReference[],
  drafts: readonly Pick<ResumeDraftSummary, "artifactId" | "title">[],
): ResumeDraftArtifactReference[] {
  return artifacts.map((artifact) => {
    const title = drafts.find((draft) => draft.artifactId === artifact.artifactId)?.title;
    return title ? { ...artifact, title } : artifact;
  });
}
