import type { ResumeSectionItem } from "./types.js";

export interface PresentedEducationFields {
  school: string;
  degree: string;
  major: string;
}

/**
 * Adapts both historical degree-first records and canonical school-first records. The page prints
 * only these three fields, so every word the user filled in must end up in one of them.
 */
export function educationFields(item: ResumeSectionItem): PresentedEducationFields {
  const title = clean(item.title);
  const organization = clean(item.organization);
  const role = clean(item.role);
  const titleParts = splitDegreeAndMajor(title);
  const roleParts = splitDegreeAndMajor(role);
  // A degree this list does not know ("BFA", "预科") is still the user's own word for it.
  const roleDegree = roleParts.degree || role;

  if (looksLikeInstitution(title) || (!looksLikeInstitution(organization) && roleParts.degree)) {
    return { school: title, degree: roleDegree, major: joinDistinct(organization, roleParts.major) };
  }
  if (titleParts.degree) {
    return {
      school: organization,
      degree: titleParts.degree,
      // The role of an old record may name the faculty, which has no place on the page.
      major: titleParts.major || roleParts.major ||
        (roleParts.degree || looksLikeInstitution(role) ? "" : role),
    };
  }
  return organization
    ? { school: organization, degree: roleDegree, major: joinDistinct(title, roleParts.major) }
    : { school: title, degree: roleDegree, major: roleParts.major };
}

const DEGREE_ABBREVIATION = String.raw`(?:[BM]\.?\s?(?:Sc|S|A|Eng|Ed|Tech|Com|Arch|Phil|Des)|[BM]\.?F\.?A|B\.?B\.?A` +
  String.raw`|E?MBA|LL\.?[BMD]|Ph\.?\s?D|D\.?Phil|Ed\.?D|J\.?D|M\.?D|MPA|MPH)\.?`;
const DEGREE_WORD = String.raw`(?:Bachelor|Master|Doctor|Associate)(?:['’]?s)?(?:\s+Degree)?`;
/** A degree is a word of its own: "Marketing" contains "Ma" and "Information Systems" contains "ms". */
const ENGLISH_DEGREE = new RegExp(
  String.raw`(?<!\p{L})(?:${DEGREE_ABBREVIATION}|${DEGREE_WORD}|Doctorate|Diploma)(?!\p{L})`, "iu",
);
const CHINESE_DEGREE = "(?:博士|硕士)研究生|研究生|博士|硕士|双?学士|(?:大学)?(?:本科|专科)|大专|中专|高职|高中";

/** The lookbehind keeps a subject whole: "心理学硕士" is no "理学硕士", "天文学博士" no "文学博士". */
function splitDegreeAndMajor(value: string): { degree: string; major: string } {
  const qualifiedChinese = value.match(
    /^(.*?)(?<![心物地药病生伦护天人言化刑书兽])(理学|工学|文学|法学|经济学|管理学|教育学|医学|农学|艺术学|哲学)(博士|硕士|学士)([（(].+[）)])?$/u,
  );
  if (qualifiedChinese) {
    return {
      degree: `${qualifiedChinese[2] ?? ""}${qualifiedChinese[3] ?? ""}`,
      major: `${qualifiedChinese[1] ?? ""}${qualifiedChinese[4] ?? ""}`.trim(),
    };
  }
  const chinese = value.match(new RegExp(`^(.*?)(${CHINESE_DEGREE})([（(].+[）)])?$`, "u"));
  if (chinese) {
    return {
      degree: chinese[2] ?? "",
      major: `${chinese[1] ?? ""}${chinese[3] ?? ""}`.trim(),
    };
  }
  // "Bachelor of Science" is one degree; only "in", or "of" after an abbreviation, starts the major.
  const english = value.match(new RegExp(
    String.raw`^(${DEGREE_WORD}(?:\s+of\s+[\p{L} &-]+?)?)\s+in\s+(.+)$`, "iu",
  )) ?? value.match(new RegExp(String.raw`^(${DEGREE_ABBREVIATION})\s+(?:in|of)\s+(.+)$`, "iu"));
  if (english) return { degree: english[1]?.trim() ?? "", major: english[2]?.trim() ?? "" };
  return looksLikeDegree(value) ? { degree: value, major: "" } : { degree: "", major: "" };
}

function looksLikeInstitution(value: string): boolean {
  return /(?:大学|学院|学校|研究院|University|College|Institute|School)/iu.test(value);
}

function looksLikeDegree(value: string): boolean {
  return /(?:博士|硕士|学士|本科|专科|大专|中专)/u.test(value) || ENGLISH_DEGREE.test(value);
}

function joinDistinct(first: string, second: string): string {
  if (!second || first.includes(second)) return first;
  return !first || second.includes(first) ? second : `${first} · ${second}`;
}

function clean(value: string | null | undefined): string {
  return value?.trim() ?? "";
}
