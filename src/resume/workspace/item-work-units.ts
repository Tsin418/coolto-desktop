import { structuralEvidenceCandidates } from "../quality/evidence-candidates.js";
import type { ResumeWorkspace } from "./types.js";

export interface ItemWorkUnit {
  workUnitId: string;
  label: string;
  kind: string;
  evidence: Array<{ evidenceId: string; text: string }>;
}

/** The units of one item as the model needs them: their IDs with the facts they consist of. */
export function itemWorkUnits(
  workspace: ResumeWorkspace,
  itemId: string,
  isOffered: (evidenceId: string) => boolean = () => true,
): ItemWorkUnit[] {
  if (workspace.workUnitMap?.status !== "ready") return [];
  const texts = new Map([
    ...structuralEvidenceCandidates(workspace.sourceSnapshot)
      .map((entry) => [entry.evidenceId, entry.sourceQuote] as const),
    ...(workspace.supplementalEvidence ?? [])
      .map((entry) => [entry.evidenceId, entry.text] as const),
  ]);
  return workspace.workUnitMap.units
    .filter((unit) => unit.itemId === itemId && unit.evidenceIds.some(isOffered))
    .map((unit) => ({
      workUnitId: unit.workUnitId,
      label: unit.label,
      kind: unit.kind,
      evidence: unit.evidenceIds.map((evidenceId) => ({
        evidenceId, text: texts.get(evidenceId) ?? "",
      })),
    }));
}
