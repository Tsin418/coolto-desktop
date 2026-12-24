/** What an application may say about the user: their own profile, experiences and resume, and the posting. */
import type { ExperienceSummary, JdRecord, UserProfile } from "../api/types.js";
import { isSkillsExperience } from "../experience/experience-kind.js";
import { educationFields } from "../resume/education-fields.js";
import type { ResumeSectionItem } from "../resume/types.js";
import type { ApplySource, PostingDelivery } from "./apply-types.js";
import type { NamingFacts } from "./naming-rule.js";

/** One text the user wrote about themselves, with the words that name it. */
export interface ApplyFactSource extends ApplySource {
  text: string;
}

export interface ApplyFacts {
  name: string;
  phone: string;
  email: string;
  years: number | null;
  latest: { organization: string; role: string; now: boolean } | null;
  school: { school: string; degree: string; major: string } | null;
  sources: ApplyFactSource[];
  /** Keywords of the posting that stand in the user's own texts, word for word. */
  shared: string[];
  job: { title: string; company: string; location: string; url: string; text: string; english: boolean };
  delivery: PostingDelivery;
}

type ProfileFacts = Pick<UserProfile, "fullName" | "phone" | "contactEmail" | "email" | "yearsOfExperience">;

export interface ApplyFactsInput {
  jd: Pick<JdRecord, "title" | "company" | "location" | "sourceUrl" | "rawText" | "requirements">;
  delivery: PostingDelivery;
  profile: Partial<ProfileFacts>;
  experiences: readonly ExperienceSummary[];
  /** The text of the resume file that goes with this application, for a user without experiences. */
  resume?: ApplyFactSource | undefined;
}

export function applyFacts(input: ApplyFactsInput): ApplyFacts {
  const { jd, profile } = input;
  const experiences = input.experiences.filter((item) => item.status === "active" && !item.deletedAt).sort(latestFirst);
  const work = experiences.find((item) => item.category === "work" && item.organization?.trim() && item.role?.trim());
  const education = experiences.find((item) => item.category === "education");
  const sources = [
    ...experiences.map((item) => ({ id: item.id, title: experienceTitle(item), text: experienceText(item) })),
    ...(input.resume ? [input.resume] : []),
  ];
  return {
    name: line(profile.fullName), phone: line(profile.phone),
    email: line(profile.contactEmail) || line(profile.email), years: profile.yearsOfExperience ?? null,
    latest: work ? { organization: line(work.organization), role: line(work.role), now: work.endDate === "present" } : null,
    school: education ? educationFields({
      title: education.title, organization: education.organization ?? "", role: education.role ?? "",
    } as ResumeSectionItem) : null,
    sources, shared: sharedKeywords(skillWords(jd), sources),
    job: {
      title: jobTitle(jd.title, jd.company), company: line(jd.company), location: line(jd.location),
      url: line(jd.sourceUrl), text: jd.rawText, english: isEnglish(jd),
    },
    delivery: input.delivery,
  };
}

export function namingFacts(facts: ApplyFacts): NamingFacts {
  return {
    name: facts.name, role: facts.job.title, company: facts.job.company, phone: facts.phone, email: facts.email,
    school: facts.school?.school ?? "", major: facts.school?.major ?? "", degree: facts.school?.degree ?? "",
    city: facts.job.location, years: facts.years ? facts.job.english ? `${facts.years} years` : `${facts.years}年` : "",
  };
}

/** A job recorded from an application has no description yet; its name tells the language then. */
function isEnglish({ rawText, title, company }: ApplyFactsInput["jd"]): boolean {
  return !/\p{Script=Han}{2}/u.test(rawText.trim() ? rawText.slice(0, 4_000) : `${title} ${company ?? ""}`);
}

/** Lists of jobs often write the company into the title; a letter names it once. */
function jobTitle(title: string, company: string | null): string {
  const name = company?.trim();
  if (!name) return line(title);
  const parts = title.split(/\s*[·|｜]\s*|\s+[-–—]\s+/u);
  const own = parts.filter((part) => part.trim() && part.trim() !== name);
  return line(own.length && own.length < parts.length ? own.join(" · ") : title);
}

function experienceTitle(item: ExperienceSummary): string {
  const place = [line(item.organization), line(item.role)].filter(Boolean).join(" · ");
  return item.category === "work" && place ? place : line(item.title);
}

function experienceText(item: ExperienceSummary): string {
  const dates = [item.startDate, item.endDate === "present" ? "至今" : item.endDate].filter(Boolean).join(" – ");
  const head = [item.title, item.organization, item.role, item.location, dates].map((value) => line(value)).filter(Boolean);
  return `${[...new Set(head)].join(" | ")}\n${isSkillsExperience(item) ? "" : item.tags.join("、")}\n${item.currentRevision?.content ?? ""}`.trim();
}

/** Some postings come without keywords. A Latin word in a Chinese requirement is a skill or a tool. */
function skillWords({ requirements }: Pick<JdRecord, "requirements">): string[] {
  const keywords = requirements.flatMap((item) => item.keywords);
  const chinese = requirements.filter((item) => /\p{Script=Han}/u.test(item.text));
  return [...keywords, ...chinese.flatMap((item) => item.text.match(/[a-z][a-z0-9+#.]*[a-z0-9+#]/giu) ?? [])];
}

function sharedKeywords(keywords: readonly string[], sources: readonly ApplyFactSource[]): string[] {
  const own = sources.map((source) => source.text).join("\n").toLowerCase();
  const found = keywords.map((word) => word.trim()).filter((word) => word.length >= 2 && word.length <= 20)
    .filter((word) => containsWord(own, word.toLowerCase()));
  return [...new Map(found.map((word) => [word.toLowerCase(), word])).values()].slice(0, 3);
}

/** "Go" does not stand in "Google". */
function containsWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "u").test(text);
}

function latestFirst(left: ExperienceSummary, right: ExperienceSummary): number {
  const end = (item: ExperienceSummary) => item.endDate === "present" ? "9999" : item.endDate ?? item.startDate ?? "";
  return end(right).localeCompare(end(left)) || (right.startDate ?? "").localeCompare(left.startDate ?? "");
}

function line(value: string | null | undefined): string {
  return value?.replace(/\s+/gu, " ").trim() ?? "";
}
