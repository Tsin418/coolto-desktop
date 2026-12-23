import type { ResumeSection, ResumeSectionItem } from "../types.js";
import {
  extractEducationDetails,
  presentEducationSupplement,
} from "../education-details.js";
import { educationFields } from "../education-fields.js";
import { presentDegree } from "../education-language.js";

/**
 * How one resume item's heading lines read on the page. Shared by the DOM
 * renderer and the PDF text integrity check, so both see the same words.
 */
export interface ResumePresentedLine {
  primary: string;
  side: string;
  primaryClass: "resume-document-entry-primary" | "resume-document-entry-secondary";
}

export interface ResumeItemPresentation {
  primary: ResumePresentedLine;
  secondary?: ResumePresentedLine;
  tertiary?: ResumePresentedLine;
}

/** One line before joining: each piece is printed verbatim, joined by a separator. */
interface LinePieces {
  primary: string[];
  side: string[];
  primaryClass: ResumePresentedLine["primaryClass"];
}

interface ItemPieces {
  primary: LinePieces;
  secondary?: LinePieces;
  tertiary?: LinePieces;
}

const PRIMARY_SEPARATOR = " · ";
const DATE_SEPARATOR = " – ";

/** Keeps template field meanings outside the shared DOM renderer. */
export function presentResumeItem(
  item: ResumeSectionItem,
  sectionType: ResumeSection["type"],
  language = "en-US",
): ResumeItemPresentation {
  const pieces = itemPieces(item, sectionType, language);
  return {
    primary: joinLine(pieces.primary),
    ...(pieces.secondary ? { secondary: joinLine(pieces.secondary) } : {}),
    ...(pieces.tertiary ? { tertiary: joinLine(pieces.tertiary) } : {}),
  };
}

/**
 * Every text piece the item's heading lines print, before the renderer joins
 * them with " · " or " – ". The separators come from whichever font Chromium
 * falls back to, so only the pieces themselves are reliable in PDF text.
 */
export function presentResumeItemPieces(
  item: ResumeSectionItem,
  sectionType: ResumeSection["type"],
  language = "en-US",
): string[] {
  const pieces = itemPieces(item, sectionType, language);
  return [pieces.primary, pieces.secondary, pieces.tertiary]
    .flatMap((line) => line ? [...line.primary, ...line.side] : []);
}

/** "公司 · 城市" without a separate location prints as two cells. */
export function splitOrganizationLocation(item: ResumeSectionItem): {
  organization: string;
  location: string;
} {
  const organization = (item.organization ?? "").trim();
  if (item.location || !organization) {
    return { organization, location: (item.location ?? "").trim() };
  }
  const parts = organization
    .split(/\s+(?:·|•|\||｜|,|，)\s+/)
    .map((value) => value.trim())
    .filter(Boolean);
  return parts.length === 2
    ? { organization: parts[0] ?? "", location: parts[1] ?? "" }
    : { organization, location: "" };
}

function itemPieces(
  item: ResumeSectionItem,
  sectionType: ResumeSection["type"],
  language: string,
): ItemPieces {
  if (sectionType === "education") return educationPieces(item, language);
  if (sectionType === "experience") return workPieces(item);
  const { organization, location } = splitOrganizationLocation(item);
  const title = sectionType === "skills" ? withoutSkillsLabel(item.title) : item.title;
  const named = trimmedPieces(title, organization);
  const secondary = optionalLine(
    item.role ? [item.role] : [],
    location ? [location] : [],
    "resume-document-entry-secondary",
  );
  return {
    primary: line(
      named.length ? named : item.role ? [item.role] : [],
      datePieces(item),
      "resume-document-entry-primary",
    ),
    ...(secondary ? { secondary } : {}),
  };
}

/** The section heading right above already says "专业技能" or "Skills". */
function withoutSkillsLabel(title: string | null | undefined): string {
  return (title ?? "").replace(/^\s*(?:专业技能\s*[：:]|Skills\s*:)\s*(?=\S)/iu, "");
}

function educationPieces(item: ResumeSectionItem, language: string): ItemPieces {
  const fields = educationFields(item);
  const supplemental = presentEducationSupplement(
    extractEducationDetails(item.raw_text),
    language,
  );
  const location = (item.location ?? "").trim();
  const secondary = optionalLine(
    trimmedPieces(fields.major, supplemental.performance),
    location ? [location] : [],
    "resume-document-entry-secondary",
  );
  const tertiary = optionalLine(
    supplemental.coursework ? [supplemental.coursework] : [],
    [],
    "resume-document-entry-secondary",
  );
  return {
    primary: line(
      trimmedPieces(fields.school, presentDegree(fields.degree, language)),
      datePieces(item),
      "resume-document-entry-primary",
    ),
    ...(secondary ? { secondary } : {}),
    ...(tertiary ? { tertiary } : {}),
  };
}

function workPieces(item: ResumeSectionItem): ItemPieces {
  const { organization, location } = splitOrganizationLocation(item);
  // A blank title falls back to the role, the same rule the other sections use.
  const position = item.title?.trim() || item.role?.trim() || "";
  const company = organization || position;
  const secondary = optionalLine(
    organization && position ? [position] : [],
    location ? [location] : [],
    "resume-document-entry-secondary",
  );
  return {
    primary: line(company ? [company] : [], datePieces(item), "resume-document-entry-primary"),
    ...(secondary ? { secondary } : {}),
  };
}

function line(
  primary: string[],
  side: string[],
  primaryClass: LinePieces["primaryClass"],
): LinePieces {
  return { primary, side, primaryClass };
}

function optionalLine(
  primary: string[],
  side: string[],
  primaryClass: LinePieces["primaryClass"],
): LinePieces | undefined {
  return primary.length || side.length ? line(primary, side, primaryClass) : undefined;
}

function joinLine(pieces: LinePieces): ResumePresentedLine {
  return {
    primary: pieces.primary.join(PRIMARY_SEPARATOR),
    side: pieces.side.join(DATE_SEPARATOR),
    primaryClass: pieces.primaryClass,
  };
}

/** Entries may be stored to the day or to the month; one page shows them all to the month. */
function datePieces(item: ResumeSectionItem): string[] {
  const months = [item.start_date, item.end_date]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.replace(/^(\d{4}-\d{2})-\d{2}$/u, "$1"));
  return [...new Set(months)];
}

function trimmedPieces(...values: Array<string | null | undefined>): string[] {
  return values.map((value) => value?.trim()).filter((value): value is string => Boolean(value));
}
