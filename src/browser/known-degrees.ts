/** Lowest first. The words of one line say the same; another degree is never offered in its place. */
const DEGREES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/高中|中专|中技|职高|\bhigh school\b|\bsecondary\b/iu, ["高中", "High School"]],
  [/大专|专科|高职|\bassociate\b/iu, ["大专", "专科", "大学专科", "Associate", "Associate's", "Associate's Degree", "Associate Degree"]],
  [/本科|学士|\bbachelor|\bundergraduate\b|\bB\.?(?:Sc|S|A|Eng|Ed|Tech|Com|Arch|F\.?A|B\.?A)\b/iu,
    ["本科", "大学本科", "Bachelor", "Bachelor's", "Bachelor's Degree", "Bachelor Degree", "学士"]],
  [/硕士|研究生|\bmaster|\bE?MBA\b|\bM\.?(?:Sc|S|A|Eng|Ed|Phil|F\.?A|P\.?A|P\.?H)\b|\bLL\.?M\b/iu,
    ["硕士", "硕士研究生", "Master", "Master's", "Master's Degree", "Master Degree"]],
  [/博士|\bdoctora|\bdoctor of\b|\bph\.?\s?d\b/iu, ["博士", "博士研究生", "Doctorate", "PhD", "Ph.D.", "Doctoral Degree"]],
];

/** -1 for a degree this list does not know. */
export function degreeRank(degree: string | undefined): number {
  const said = degree?.normalize("NFKC") ?? "";
  return DEGREES.findLastIndex(([is]) => is.test(said));
}

/** The user's own word for the degree, and the same degree in other words. `name`: what the column is called. */
export function degreeChoices(degree: string | undefined, name = ""): string[] {
  const own = degree?.trim() ?? "";
  // 本科 is a level of study; the degree it leads to is called 学士.
  if (/学位/u.test(name) && /科|高中|中专|高职/u.test(own)) return degreeRank(own) === 2 ? ["学士", own, "学士学位"] : [];
  return [own, ...(DEGREES[degreeRank(own)]?.[1] ?? []).filter((word) => word !== own)];
}

/** Undefined when nobody can tell which one that is. */
export function highestStudy<T extends { degree?: string }>(studies: readonly T[]): T | undefined {
  if (studies.length < 2) return studies[0];
  const ranks = studies.map(({ degree }) => degreeRank(degree));
  return ranks.includes(-1) ? undefined : studies[ranks.indexOf(Math.max(...ranks))];
}
