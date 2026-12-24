import type { ResumeDraftArtifactReference, ResumeDraftSummary } from "../../../../resume/draft/types.js";

export type ResumeCard = ResumeDraftArtifactReference & Pick<ResumeDraftSummary, "usable">;

/** A chat keeps the name a resume had when it was written there; the card shows the name of today. */
export function artifactsWithCurrentNames(
  artifacts: readonly ResumeDraftArtifactReference[],
  drafts: readonly Pick<ResumeDraftSummary, "artifactId" | "title" | "usable">[],
): ResumeCard[] {
  return artifacts.map((artifact) => {
    const draft = drafts.find(({ artifactId }) => artifactId === artifact.artifactId);
    return draft ? { ...artifact, ...(draft.title ? { title: draft.title } : {}),
      ...(draft.usable ? { usable: true } : {}) } : artifact;
  });
}
