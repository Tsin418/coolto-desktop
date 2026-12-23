import { presentRanking } from "./education-language.js";

export interface EducationDetails {
  gpa: string;
  /** Set only when the sole stated GPA is a major GPA, so it is labelled as such. */
  gpaScope?: "major";
  ranking: string;
  courses: string;
}

export interface EducationSupplementalPresentation {
  performance: string;
  coursework: string;
}

/** Extracts only explicitly stated education facts; unmatched prose is omitted. */
export function extractEducationDetails(
  source: string | null | undefined,
): EducationDetails {
  const text = cleanSource(source);
  const gpa = extractGpa(text);
  return {
    gpa: gpa.value,
    ...(gpa.scope === "major" ? { gpaScope: "major" as const } : {}),
    ranking: extractRanking(text),
    courses: extractCourses(text),
  };
}

/** Stores a deterministic, display-ready education supplement in raw_text. */
export function projectEducationRawText(
  source: string | null | undefined,
  language: string,
  courses: readonly string[] = [],
): string | null {
  const extracted = extractEducationDetails(source);
  const details = {
    ...extracted,
    courses: presentCourses(courses, language),
  };
  const presented = presentEducationSupplement(details, language);
  const lines = [presented.performance, presented.coursework].filter(Boolean);
  return lines.length ? lines.join("\n") : null;
}

export function presentEducationSupplement(
  details: EducationDetails,
  language: string,
): EducationSupplementalPresentation {
  const chinese = language.toLocaleLowerCase().startsWith("zh");
  const gpaLabel = details.gpaScope === "major"
    ? chinese ? "专业 GPA" : "Major GPA"
    : "GPA";
  const ranking = presentRanking(details.ranking, language);
  const performance = details.gpa
    ? `${gpaLabel} ${details.gpa}${ranking ? chinese ? `（${ranking}）` : ` (${ranking})` : ""}`
    : ranking;
  const coursework = details.courses
    ? `${chinese ? "主修课程：" : "Relevant Coursework: "}${details.courses}`
    : "";
  return { performance, coursework };
}

type GpaScope = "overall" | "major" | "unqualified";

/**
 * Qualified GPAs: "专业绩点 3.9/4.0，总绩点 3.5/4.0" states an overall GPA of
 * 3.5, so the overall one wins, then an unqualified one; a major GPA is used
 * only when nothing else is stated, and then keeps its "major" label.
 */
const GPA_PATTERN =
  /(?:(总|综合|累计|专业课|专业|主修|\b(?:overall|cumulative|total|major))[ \t]*)?(?:\bGPA\b|平均绩点|绩点)[ \t]*(?:[:：]|为|是)?[ \t]*(\d+(?:\.\d+)?(?:[ \t]*\/[ \t]*\d+(?:\.\d+)?)?)/giu;

function extractGpa(text: string): { value: string; scope: GpaScope } {
  const stated = [...text.matchAll(GPA_PATTERN)].map((match) => ({
    value: match[2]!.replace(/[ \t]+/gu, ""),
    scope: gpaScope(match[1]),
  }));
  const chosen = stated.find((gpa) => gpa.scope === "overall") ??
    stated.find((gpa) => gpa.scope === "unqualified") ??
    stated.find((gpa) => gpa.scope === "major");
  return chosen ?? { value: "", scope: "unqualified" };
}

function gpaScope(qualifier: string | undefined): GpaScope {
  if (!qualifier) return "unqualified";
  return /^(?:专业课|专业|主修|major)$/iu.test(qualifier) ? "major" : "overall";
}

/** Optional ranking words that may lead "前 N%" ("专业成绩排名前 10%"). */
const RANKING_LEAD =
  /(?:(专业|年级|综合|班级)[ \t]*)?(?:成绩[ \t]*)?(?:排名[ \t]*(?:[:：][ \t]*)?)?(?:位列[ \t]*)?$/u;

function extractRanking(text: string): string {
  for (const match of text.matchAll(/前[ \t]*(\d+(?:\.\d+)?)[ \t]*%/gu)) {
    const before = text.slice(0, match.index).replace(/[ \t]+$/u, "");
    const lead = RANKING_LEAD.exec(before);
    // Without a ranking word, 前 glued to another Han word is not a rank:
    // "提前 20% 完成" (finished early), "目前 30%" (currently).
    if (!lead?.[0] && /\p{Script=Han}$/u.test(before)) continue;
    return `${lead?.[1] ?? ""}前 ${match[1]}%`;
  }
  const top = text.match(/\btop[ \t]+(\d+(?:\.\d+)?)[ \t]*%(?:[ \t]+(?:in|of)[ \t]+(?:my[ \t]+|the[ \t]+)?(major|year|class)\b)?/iu);
  if (top?.[1]) return `Top ${top[1]}%${top[2] ? ` in ${top[2].toLowerCase()}` : ""}`;
  const rank = text.match(/\brank(?:ed)?[ \t]+(\d+)[ \t]*\/[ \t]*(\d+)(?:[ \t]+in[ \t]+(?:my[ \t]+|the[ \t]+)?(major|year|class)\b)?/iu);
  if (rank) return `Rank ${rank[1]}/${rank[2]}${rank[3] ? ` in ${rank[3].toLowerCase()}` : ""}`;
  const fraction = text.match(
    /(?:(专业|年级|综合|班级)[ \t]*)?(?:成绩[ \t]*)?排名[ \t]*(?:[:：][ \t]*)?(?:第[ \t]*)?(\d+)[ \t]*\/[ \t]*(\d+)/u,
  );
  if (fraction?.[2] && fraction[3]) {
    return `${fraction[1] ?? ""}排名 ${fraction[2]}/${fraction[3]}`;
  }
  return "";
}

function extractCourses(text: string): string {
  const line = text.split(/\r?\n/u).map((value) => value.trim()).find(
    (value) => value.startsWith("主修课程:") ||
      value.startsWith("Relevant Coursework:"),
  );
  if (!line) return "";
  const separator = line.indexOf(":") >= 0 ? ":" : "：";
  return cleanCourses(line.slice(line.indexOf(separator) + 1));
}

function presentCourses(courses: readonly string[], language: string): string {
  const cleaned = [...new Set(courses.map((course) => course.trim()).filter(Boolean))];
  if (!cleaned.length) return "";
  const englishOnly = cleaned.every((course) =>
    !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
      .test(course)
  );
  return cleaned.join(language.toLowerCase().startsWith("zh") && !englishOnly
    ? "、"
    : ", ");
}

function cleanCourses(value: string): string {
  return value
    .replace(/^[：:、,，\s]+/u, "")
    .replace(/[。.!！?？；;，,\s]+$/u, "")
    .trim();
}

function cleanSource(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(/^[ \t]*(?:[-*•]|\d+[.)、])[ \t]*/gmu, "")
    .trim();
}
