import type { ResumeSourceSnapshot } from "../source-types.js";
import type { ResumeStructure } from "../types.js";
import type { ResumeWorkspace } from "./types.js";

export function retainContentAcrossSourceExpansion(
  fresh: ResumeStructure,
  previous: ResumeWorkspace,
  nextSnapshot: ResumeSourceSnapshot,
) {
  const unchangedExperiences = unchangedExperienceIds(
    previous.sourceSnapshot,
    nextSnapshot,
  );
  const previousItems = new Map(
    previous.structure.sections.flatMap((section) =>
      section.items.map((item) => [item.id, item] as const),
    ),
  );
  const structure = structuredClone(fresh);
  const retainedBulletIds = new Set<string>();
  const citesRetainedSources = bulletSourcesRetained(
    previous,
    nextSnapshot,
    unchangedExperiences,
  );
  for (const section of structure.sections) {
    for (const item of section.items) {
      if (!item.source_experience_id) continue;
      if (!unchangedExperiences.has(item.source_experience_id)) continue;
      const prior = previousItems.get(item.id);
      if (!prior) continue;
      item.bullets = structuredClone(
        prior.bullets.filter((bullet) => citesRetainedSources(bullet.id)),
      );
      item.bullets.forEach((bullet) => retainedBulletIds.add(bullet.id));
    }
  }
  const bindings = previous.bindings.filter((binding) =>
    retainedBulletIds.has(binding.bulletId),
  );
  const bulletProvenance = (previous.bulletProvenance ?? []).filter(
    (entry) => retainedBulletIds.has(entry.bulletId),
  );
  const augmentedBullets = (previous.augmentedBullets ?? []).filter(
    (entry) => retainedBulletIds.has(entry.bulletId),
  );
  const augmentedFragments = (previous.augmentedFragments ?? []).filter(
    (entry) => retainedBulletIds.has(entry.bulletId),
  );
  const pending = hasPendingConfirmation(
    bulletProvenance,
    augmentedFragments,
  );
  return {
    structure,
    bindings: structuredClone(bindings),
    bulletProvenance: structuredClone(bulletProvenance),
    augmentedBullets: structuredClone(augmentedBullets),
    augmentedFragments: structuredClone(augmentedFragments),
    awaitingUserConfirmation: pending
      ? structuredClone(previous.awaitingUserConfirmation ?? {
          note: "agent_augmented content requires confirmation",
        })
      : null,
  };
}

function unchangedExperienceIds(
  previous: ResumeSourceSnapshot,
  next: ResumeSourceSnapshot,
): Set<string> {
  const before = new Map(
    previous.experiences.map((experience) => [experience.id, experience]),
  );
  return new Set(next.experiences.flatMap((experience) => {
    const prior = before.get(experience.id);
    return prior &&
      prior.revisionId === experience.revisionId &&
      prior.contentHash === experience.contentHash
      ? [experience.id]
      : [];
  }));
}

/**
 * Skills bullets may cite any experience, so the item's own source being
 * unchanged is not enough: every cited excerpt must still be selected and
 * unchanged, and cited user supplements must still belong to the selection.
 */
function bulletSourcesRetained(
  previous: ResumeWorkspace,
  next: ResumeSourceSnapshot,
  unchanged: ReadonlySet<string>,
): (bulletId: string) => boolean {
  const selected = new Set(next.experiences.map((experience) => experience.id));
  const bindings = new Map(
    previous.bindings.map((binding) => [binding.bulletId, binding]),
  );
  const provenance = new Map(
    (previous.bulletProvenance ?? []).map((entry) => [entry.bulletId, entry]),
  );
  const supplementalOwner = new Map(
    (previous.supplementalEvidence ?? []).map((entry) =>
      [entry.evidenceId, entry.experienceId] as const),
  );
  return (bulletId) =>
    (bindings.get(bulletId)?.excerpts ?? []).every((excerpt) =>
      unchanged.has(excerpt.experienceId)
    ) &&
    (provenance.get(bulletId)?.evidenceIds ?? []).every((evidenceId) => {
      const owner = supplementalOwner.get(evidenceId);
      return owner === undefined || selected.has(owner);
    });
}

function hasPendingConfirmation(
  provenance: NonNullable<ResumeWorkspace["bulletProvenance"]>,
  fragments: NonNullable<ResumeWorkspace["augmentedFragments"]>,
): boolean {
  return provenance.some((entry) => entry.confirmation === "pending") ||
    fragments.some((entry) => entry.confirmation === "pending");
}
