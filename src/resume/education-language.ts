/**
 * Degree levels and rankings are fixed terms, so an English resume can say them in English without a
 * model. Schools, majors and places are the user's own names and stay as they were written.
 */
const FIELDS: Readonly<Record<string, string>> = {
  理学: "Science", 工学: "Engineering", 文学: "Arts", 法学: "Law", 经济学: "Economics", 管理学: "Management",
  教育学: "Education", 医学: "Medicine", 农学: "Agriculture", 艺术学: "Fine Arts", 哲学: "Philosophy",
};
const LEVELS: Readonly<Record<string, string>> = { 博士: "Doctor", 硕士: "Master", 学士: "Bachelor" };
/** 本科 and 专科 name the programme, not a degree that was awarded, and are not turned into one. */
const DEGREES: Readonly<Record<string, string>> = {
  博士: "Doctoral Degree", 博士研究生: "Doctoral Degree", 硕士: "Master's Degree", 硕士研究生: "Master's Degree",
  学士: "Bachelor's Degree", 双学士: "Dual Bachelor's Degree", 研究生: "Postgraduate Program",
  本科: "Undergraduate Program", 大学本科: "Undergraduate Program", 专科: "Junior College", 大学专科: "Junior College",
  大专: "Junior College", 高职: "Higher Vocational College", 中专: "Vocational Secondary School", 高中: "High School",
};

export function presentDegree(degree: string, language: string): string {
  if (isChinese(language)) return degree;
  const qualified = /^(.+学)(博士|硕士|学士)$/u.exec(degree);
  const field = qualified ? FIELDS[qualified[1]!] : undefined;
  return field ? `${LEVELS[qualified![2]!]} of ${field}` : DEGREES[degree] ?? degree;
}

const SCOPES = [["专业", "major"], ["年级", "year"], ["班级", "class"]] as const;

/** Reads "专业前 10%", "专业排名 5/112", "Top 5%", "Top 10% in major" and "Rank 5/112" alike. */
export function presentRanking(ranking: string, language: string): string {
  const share = /^(专业|年级|综合|班级)?前 ([\d.]+)%$/u.exec(ranking) ??
    /^()Top ([\d.]+)%(?: in (major|year|class))?$/iu.exec(ranking);
  const place = /^(专业|年级|综合|班级)?排名 (\d+\/\d+)$/u.exec(ranking) ??
    /^()Rank (\d+\/\d+)(?: in (major|year|class))?$/iu.exec(ranking);
  const found = share ?? place;
  if (!found) return ranking;
  const scope = SCOPES.find(([chinese, english]) =>
    chinese === found[1] || english === found[3]?.toLowerCase());
  if (isChinese(language)) {
    const lead = found[1] || scope?.[0] || "";
    return share ? `${lead}前 ${found[2]}%` : `${lead}排名 ${found[2]}`;
  }
  const tail = scope ? ` in ${scope[1]}` : "";
  return share ? `Top ${found[2]}%${tail}` : `Rank ${found[2]}${tail}`;
}

function isChinese(language: string): boolean {
  return language.toLowerCase().startsWith("zh");
}
