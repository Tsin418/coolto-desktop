import type { ResumeContact, ResumeSection } from "../../../../resume/types.js";
import { safeContactLink } from "./contact-link.js";

// Item lines live in src/resume so the PDF text integrity check reads the same words.
export {
  presentResumeItem,
  type ResumeItemPresentation,
  type ResumePresentedLine,
} from "../../../../resume/render/item-presentation.js";

const SECTION_ORDER: Readonly<Record<string, number>> = {
  education: 0, experience: 1, project: 2, other: 3, skill: 4, skills: 4,
};

export interface ResumePresentedContact {
  text: string;
  href?: string;
}

export function presentResumeContacts(
  contact: ResumeContact | null,
): ResumePresentedContact[] {
  if (!contact) return [];
  return [
    textContact(contact.phone),
    textContact(contact.email),
    textContact(contact.location),
    linkContact(contact.linkedin),
    linkContact(contact.github),
    linkContact(contact.website),
  ].filter((value): value is ResumePresentedContact => Boolean(value));
}

export function orderResumeSections(
  sections: readonly ResumeSection[],
): ResumeSection[] {
  return sections
    .map((section, index) => ({ section, index }))
    .sort((left, right) =>
      (SECTION_ORDER[left.section.type] ?? 3.5) -
        (SECTION_ORDER[right.section.type] ?? 3.5) || left.index - right.index)
    .map(({ section }) => section)
    .filter((section) => section.type !== "summary");
}

function textContact(value: string | null | undefined): ResumePresentedContact | undefined {
  const text = value?.trim();
  return text ? { text } : undefined;
}

function linkContact(value: string | null | undefined): ResumePresentedContact | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const href = safeContactLink(text);
  return href ? { text, href } : undefined;
}
