import type { MeasuredSemanticTailCandidate } from
  "./semantic-tail-rewrite-measurement.js";
import { compareSemanticTailCandidates } from
  "./semantic-tail-rewrite-selector.js";
import type { ResumeWorkspace } from "./types.js";

type Candidate = MeasuredSemanticTailCandidate;

export interface SemanticTailEvidenceConflict {
  candidate: Candidate;
  reason: string;
}

/**
 * Evidence a tail rewrite adds is single-use, and the formal write rejects
 * the whole item when two bullets absorb the same evidence. So the first
 * selected target keeps it; a later one falls back to its best eligible
 * candidate without that evidence, or is rejected before writing.
 */
export function claimSemanticTailEvidence(
  workspace: ResumeWorkspace,
  selected: readonly Candidate[],
  eligible: readonly Candidate[],
): { selected: Candidate[]; conflicts: SemanticTailEvidenceConflict[] } {
  const added = addedTailEvidence(workspace);
  const owner = new Map<string, string>();
  const taken = (candidate: Candidate) =>
    added(candidate).find((evidenceId) => owner.has(evidenceId));
  // The selector allows one line-reducing rewrite per batch; keep it so.
  const reduces = (candidate: Candidate) =>
    candidate.lineCount < candidate.currentLineCount;
  const kept: Candidate[] = [];
  const conflicts: SemanticTailEvidenceConflict[] = [];
  for (const candidate of selected) {
    const claimed = taken(candidate);
    const choice = claimed === undefined ? candidate : eligible
      .filter((item) =>
        item.bulletId === candidate.bulletId && item !== candidate &&
        taken(item) === undefined && (!reduces(item) || reduces(candidate))
      )
      .sort(compareSemanticTailCandidates)[0];
    if (claimed !== undefined) {
      conflicts.push({
        candidate,
        reason: `新 evidence ${claimed} 已由本批次 bullet ${owner.get(claimed)} 使用；同一 evidence 只能写入一条 bullet`,
      });
    }
    if (!choice) continue;
    kept.push(choice);
    added(choice).forEach((evidenceId) => owner.set(evidenceId, choice.bulletId));
  }
  return { selected: kept, conflicts };
}

/** Working baselines must not rely on evidence another target now holds. */
export function unclaimedTailCandidates(
  workspace: ResumeWorkspace,
  measured: readonly Candidate[],
  selected: readonly Candidate[],
): Candidate[] {
  const added = addedTailEvidence(workspace);
  const owner = new Map(selected.flatMap((candidate) =>
    added(candidate).map((evidenceId) => [evidenceId, candidate.bulletId] as const)
  ));
  return measured.filter((candidate) => added(candidate).every((evidenceId) =>
    (owner.get(evidenceId) ?? candidate.bulletId) === candidate.bulletId
  ));
}

function addedTailEvidence(
  workspace: ResumeWorkspace,
): (candidate: Candidate) => string[] {
  const current = new Map((workspace.bulletProvenance ?? []).map((entry) =>
    [entry.bulletId, new Set(entry.evidenceIds)] as const
  ));
  return (candidate) => candidate.evidenceIds.filter((evidenceId) =>
    !current.get(candidate.bulletId)?.has(evidenceId)
  );
}
