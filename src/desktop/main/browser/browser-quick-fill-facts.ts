import type { ExperienceReader, ExperienceSummary, UserProfileReader } from "../../../api/types.js";
import type { AnswerVaultStore } from "../../../agent-task/answer-vault-store.js";
import type { KnownFacts } from "../../../browser/known-field-values.js";
import { experienceSections } from "../../../fill-pad/pad-sections.js";

export interface QuickFactSources {
  profiles: UserProfileReader;
  experiences: Pick<ExperienceReader, "searchExperiences">;
  agentHarness: { answers: Pick<AnswerVaultStore, "list"> };
}

/** The user's own material for one site. A part that cannot be read is left out, not guessed. */
export async function readKnownFacts(sources: QuickFactSources, domain: string | undefined): Promise<KnownFacts> {
  const [profile, experiences, answers] = await Promise.all([
    sources.profiles.getUserProfile().catch(() => undefined),
    allExperiences(sources).catch(() => []),
    sources.agentHarness.answers.list(domain ? { domain } : {}).catch(() => []),
  ]);
  const sections = experienceSections(experiences);
  const entries = (id: string): Array<Record<string, string>> => (sections.find((section) => section.id === id)?.groups ?? []).map((group) =>
    ({ id: group.id, ...Object.fromEntries(group.items.map((item) => [item.id.slice(item.id.lastIndexOf(":") + 1), item.value])) }));
  // Where no company is saved, the list for copying shows the title of the entry in its place.
  const employed = new Set(experiences.filter((item) => item.organization?.trim()).map((item) => `experience:${item.id}`));
  const text = (value: string | null | undefined): string | undefined => value?.trim() || undefined;
  return {
    name: text(profile?.fullName), phone: text(profile?.phone), city: text(profile?.location),
    email: text(profile?.contactEmail) ?? text(profile?.email),
    linkedin: text(profile?.linkedinUrl), github: text(profile?.githubUrl), website: text(profile?.personalWebsite),
    currentCompany: text(profile?.currentCompany), currentTitle: text(profile?.currentTitle),
    education: entries("education"),
    work: entries("work").map(({ id, organization, ...rest }) => ({ ...rest, ...(organization && employed.has(id!) ? { company: organization } : {}) })),
    answers: answers.map((entry) => ({ question: entry.questionKey, answer: entry.value })),
  };
}

async function allExperiences({ experiences }: QuickFactSources): Promise<ExperienceSummary[]> {
  const all: ExperienceSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await experiences.searchExperiences({ limit: 500, ...(cursor ? { cursor } : {}) });
    all.push(...page.items);
    cursor = page.items.length ? page.nextCursor ?? undefined : undefined;
  } while (cursor && all.length < 2_000);
  return all;
}
