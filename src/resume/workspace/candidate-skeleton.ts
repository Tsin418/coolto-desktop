import type { ResumeSourceExperienceSnapshot, ResumeSourceSnapshot } from "../source-types.js";
import type {
  ResumeSection,
  ResumeSectionItem,
  ResumeStructure,
} from "../types.js";
import {
  RESUME_DEFAULT_TARGET_USAGE_RATIO,
  RESUME_GLOBAL_MINIMUM_USAGE_RATIO,
} from "../compiler-types.js";
import { defaultResumeBodyLineHeight } from "../layout-line-spacing.js";
import { projectEducationRawText } from "../education-details.js";
import { compareEducation } from "../education-order.js";
import { ResumeWorkspaceError } from "./errors.js";
import type { ResumeCandidateLanguage } from "./types.js";
import {
  collectSkillEvidence,
  resumeSectionRegistry,
} from "./section-registry.js";
import { compareResumeExperienceRecency } from "./experience-recency.js";
import { RESUME_TAIL_POLICY_V2 } from "../tail-policy.js";

/** resume-standard 9.75pt -> Chinese 五号 10.5pt; renderer cap is 1.08. */
const STANDARD_FIVE_POINT_BODY_SCALE = 10.5 / 9.75;

export function buildResumeSkeleton(
  snapshot: ResumeSourceSnapshot,
  experienceOrder: readonly string[],
  language: ResumeCandidateLanguage,
): ResumeStructure {
  const ordered = resolveOrderedExperiences(snapshot, experienceOrder);
  const education = ordered.filter((experience) => experience.category === "education");
  if (!education.length) {
    throw new ResumeWorkspaceError(
      "missing_education_source",
      "Resume generation requires at least one selected education experience.",
    );
  }
  const sections = resumeSectionRegistry(ordered, language).map((definition) =>
    createSection(
      definition.id,
      definition.type,
      definition.heading,
      definition.experiences,
      ordered,
      language,
    ),
  );
  return {
    language,
    contact: resumeContact(snapshot.profile),
    sections,
    layout_template_id: snapshot.template.templateId,
    layout_profile_version: snapshot.template.profileVersion,
    layout_profile_hash: snapshot.template.profileHash,
    tail_policy_version: RESUME_TAIL_POLICY_V2.version,
    layout_tuning: {
      body_font_scale: snapshot.template.templateId === "resume-standard"
        ? STANDARD_FIVE_POINT_BODY_SCALE
        : 1,
      body_line_height: defaultResumeBodyLineHeight(snapshot.template.templateId),
      section_gap_scale: 1,
      item_gap_scale: 1,
      bullet_gap_scale: 1,
    },
    layout_target_band: {
      minimum: RESUME_GLOBAL_MINIMUM_USAGE_RATIO,
      target: RESUME_DEFAULT_TARGET_USAGE_RATIO,
      // A dense one-page resume is valid. Overflow/page count, rather than
      // an arbitrary 98% comfort band, is the upper gate.
      maximum: 1,
    },
  };
}

export function resumeContact(profile: ResumeSourceSnapshot["profile"]): ResumeStructure["contact"] {
  return {
    name: profile.fullName,
    email: profile.contactEmail,
    phone: profile.phone,
    location: profile.location,
    linkedin: profile.linkedinUrl,
    github: profile.githubUrl,
    website: profile.personalWebsite,
  };
}

function resolveOrderedExperiences(
  snapshot: ResumeSourceSnapshot,
  order: readonly string[],
): ResumeSourceExperienceSnapshot[] {
  const ids = order.map((value) => value.trim());
  const snapshotIds = new Set(snapshot.experiences.map((experience) => experience.id));
  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => !snapshotIds.has(id))
  ) {
    throw new ResumeWorkspaceError(
      "invalid_experience_order",
      "Experience display order contains a duplicate or unknown experience.",
    );
  }
  const byId = new Map(snapshot.experiences.map((experience) => [experience.id, experience]));
  const education = snapshot.experiences
    .filter((experience) => experience.category === "education")
    .sort(compareEducation);
  const nonEducation = snapshot.experiences.filter(
    (experience) => experience.category !== "education",
  );
  const orderedNonEducationIds = ids.filter(
    (id) => byId.get(id)?.category !== "education",
  );
  if (
    orderedNonEducationIds.length !== nonEducation.length ||
    nonEducation.some((experience) => !orderedNonEducationIds.includes(experience.id))
  ) {
    throw new ResumeWorkspaceError(
      "invalid_experience_order",
      "Experience display order must contain every non-education source exactly once.",
    );
  }
  return [
    ...education,
    ...orderedNonEducationIds.map((id) => byId.get(id)!),
  ];
}

function createSection(
  id: string,
  type: ResumeSection["type"],
  heading: string,
  experiences: readonly ResumeSourceExperienceSnapshot[],
  allOrdered: readonly ResumeSourceExperienceSnapshot[],
  language: ResumeCandidateLanguage,
): ResumeSection {
  if (type === "skills" && !experiences.length) {
    return { id, type, heading, items: synthesizeSkillItems(allOrdered, language) };
  }
  return {
    id,
    type,
    heading,
    items: orderSectionExperiences(type, experiences)
      .map((experience) => createItem(experience, language)),
  };
}

function orderSectionExperiences(
  type: ResumeSection["type"],
  experiences: readonly ResumeSourceExperienceSnapshot[],
): ResumeSourceExperienceSnapshot[] {
  return type === "experience" || type === "project"
    ? [...experiences].sort(compareResumeExperienceRecency)
    : [...experiences];
}

/**
 * When no explicit skills experience exists, the skills section is built
 * from traceable tags: one item per experience whose tag appears in its own
 * content. The item title carries the skill words so the writer and the
 * agent can author evidence-bound skill bullets.
 */
function synthesizeSkillItems(
  experiences: readonly ResumeSourceExperienceSnapshot[],
  language: ResumeCandidateLanguage,
): ResumeSectionItem[] {
  const byExperience = new Map<string, string[]>();
  for (const { skill, experienceId } of collectSkillEvidence(experiences)) {
    const list = byExperience.get(experienceId) ?? [];
    list.push(skill);
    byExperience.set(experienceId, list);
  }
  const firstExperience = [...byExperience.keys()][0];
  if (!firstExperience) return [];
  // The same tag can appear on several experiences ("Python" in two roles);
  // dedupe while keeping the first occurrence order for a clean title.
  const skills = [...new Set([...byExperience.values()].flat())];
  return [
    {
      id: "item-skills-synthetic",
      title: language === "en-US"
        ? `Skills: ${skills.join(", ")}`
        : `专业技能：${skills.join("、")}`,
      organization: null,
      role: null,
      location: null,
      start_date: null,
      end_date: null,
      source_experience_id: firstExperience,
      bullets: [],
      raw_text: null,
    },
  ];
}

function createItem(
  experience: ResumeSourceExperienceSnapshot,
  language: ResumeCandidateLanguage,
): ResumeSectionItem {
  return {
    id: `item-${experience.id}`,
    title: experience.title,
    organization: experience.organization,
    role: experience.role,
    location: experience.location,
    start_date: experience.startDate,
    end_date: presentEndDate(experience.endDate, language),
    source_experience_id: experience.id,
    bullets: [],
    raw_text: experience.category === "education"
      ? projectEducationRawText(experience.content, language)
      : null,
  };
}

/** Experience keeps the `present` sentinel; the resume stores the shown word. */
function presentEndDate(value: string | null, language: string): string | null {
  if (value !== "present") return value;
  return language.toLowerCase().startsWith("zh") ? "至今" : "Present";
}
