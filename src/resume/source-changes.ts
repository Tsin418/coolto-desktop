import { sourceTextStillSupports } from "./source-additions.js";
import type { ResumeSourceExperienceSnapshot, ResumeSourceSnapshot } from "./source-types.js";
import { sha256, stableStringify } from "./stable-snapshot.js";

type Experience = Readonly<ResumeSourceExperienceSnapshot>;

/** What a resume prints of an experience besides its text. */
const DETAILS: readonly [label: string, read: (experience: Experience) => unknown][] = [
  ["标题", (experience) => experience.title],
  ["公司或组织", (experience) => experience.organization],
  ["角色", (experience) => experience.role],
  ["地点", (experience) => experience.location],
  ["起止时间", (experience) => [experience.startDate, experience.endDate]],
  ["分类", (experience) => [experience.category, experience.resumeSectionKey, experience.resumeSectionLabel]],
];

/**
 * What the user changed since a draft was written, as sentences, when it concerns the facts of the
 * draft. Contact data is not among them: it is taken over. Neither are tags, dates of saving and a
 * job that was deleted. An empty list means that the draft can be edited on.
 */
export function resumeSourceChanges(
  saved: ResumeSourceSnapshot,
  current: ResumeSourceSnapshot,
  suppliedFacts: readonly { experienceId: string; text: string }[],
): string[] {
  const now = new Map(current.experiences.map((experience) => [experience.id, experience]));
  const before = new Set(saved.experiences.map((experience) => experience.id));
  return [
    ...saved.experiences.flatMap((experience) => {
      const after = now.get(experience.id);
      if (!after) return [unavailableExperience(experience)];
      const details = DETAILS.filter(([, read]) =>
        stableStringify(read(experience)) !== stableStringify(read(after))
      ).map(([label]) => `经历「${experience.title}」的${label}改过。`);
      return sourceTextStillSupports(experience, after, suppliedFacts)
        ? details : [...details, `经历「${experience.title}」的正文改过。`];
    }),
    ...current.experiences.filter((experience) => !before.has(experience.id))
      .map((experience) => `新增了教育经历「${experience.title}」。`),
    ...(saved.jd && current.jd && saved.jd.contentHash !== current.jd.contentHash
      ? [`岗位「${saved.jd.title}」的内容改过。`] : []),
  ];
}

export function unavailableExperience(experience: Pick<Experience, "title">): string {
  return `经历「${experience.title}」已归档、删除或暂时不可用。`;
}

/** The sources of a draft with the profile as it is now; the experiences stay as they were read. */
export function withSourceProfile<T extends ResumeSourceSnapshot>(saved: T, profile: T["profile"]): T {
  const { capturedAt, sourceFingerprint: _fingerprint, ...payload } = { ...saved, profile };
  return { ...payload, capturedAt, sourceFingerprint: sha256(stableStringify(payload)) } as unknown as T;
}
