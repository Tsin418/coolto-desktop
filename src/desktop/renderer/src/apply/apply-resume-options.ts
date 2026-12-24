import type { ApplyResumeChoice, DeliveryResumeFile, JobRepositorySnapshot } from "../../../shared/types.js";

export type ApplyResumeKind = "targeted" | "preferred" | "generic" | "original" | "other";

export interface ApplyResumeOption {
  /** One string for a list of choices. */
  value: string;
  choice: ApplyResumeChoice;
  kind: ApplyResumeKind;
  title: string;
  /** The job it was written for, when that is another one. */
  forJob: string | null;
  belowStandard: boolean;
}

const ORDER: readonly ApplyResumeKind[] = ["targeted", "preferred", "generic", "original", "other"];

/** Every resume that can be sent, the most fitting first: written for this job, the user's own main file, a general one. */
export function applyResumeOptions(snapshot: JobRepositorySnapshot, jdId: string): ApplyResumeOption[] {
  const targeted = new Set(snapshot.jds.find((jd) => jd.id === jdId)?.targetedResumeIds ?? []);
  const saved = snapshot.resumes.flatMap(({ entry, resumeId, kind, primaryJd }): Array<ApplyResumeOption & { at: string }> => {
    if (!resumeId || !entry.cloud || entry.cloud.status === "archived") return [];
    const own = targeted.has(resumeId);
    return [{
      value: `library:${resumeId}`, choice: { kind: "library", id: resumeId },
      kind: own ? "targeted" : kind === "generic" ? "generic" : "other",
      title: entry.displayTitle, forJob: own || primaryJd.state === "empty" ? null : primaryJd.title,
      belowStandard: entry.cloud.qualityStatus === "needs_revision" || entry.cloud.qualityStatus === "failed",
      at: entry.cloud.updatedAt,
    }];
  }).sort((left, right) => right.at.localeCompare(left.at));
  return [...saved.map(({ at: _at, ...option }) => option), ...snapshot.deliveryResumeFiles.filter(({ slot }) => slot !== null).map(fileOption)]
    .sort((left, right) => ORDER.indexOf(left.kind) - ORDER.indexOf(right.kind));
}

function fileOption(file: DeliveryResumeFile): ApplyResumeOption {
  return {
    value: `file:${file.id}`, choice: { kind: "file", id: file.id }, kind: file.preferred ? "preferred" : "original",
    title: file.title, forJob: null, belowStandard: false,
  };
}

/**
 * What the user chose for this job before, while it is still there; then one written for this job, then the
 * one used for the job before; otherwise the best one. Never one written for another job.
 */
export function chosenResume(
  options: readonly ApplyResumeOption[], saved: ApplyResumeChoice | null, carried?: ApplyResumeChoice,
): ApplyResumeOption | undefined {
  const same = (wanted: ApplyResumeChoice | null | undefined) =>
    options.find(({ choice }) => choice.kind === wanted?.kind && choice.id === wanted.id);
  const before = same(carried);
  return same(saved) ?? options.find(({ kind }) => kind === "targeted") ??
    (before && before.kind !== "other" ? before : options.find(({ kind }) => kind !== "other"));
}
