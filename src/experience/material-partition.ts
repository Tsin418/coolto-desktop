const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NUMBER = "0?[1-9]|1[0-2]";
/** "2019.09", "2019/9", "2019 年 9 月", "09/2019" and "Sept 2019", as resumes write a month. */
const MONTH = [
  `\\d{4}\\s*[./-]\\s*(?:${NUMBER})(?!\\d)`, `\\d{4}\\s*年\\s*(?:${NUMBER})(?!\\d)\\s*月?`,
  `(?:${NUMBER})\\s*/\\s*\\d{4}`, `(?:${MONTH_NAMES.join("|")})[a-z]{0,6}\\.?,?\\s+\\d{4}`,
].join("|");
const EDUCATION_RANGE = new RegExp(
  `(?<![\\d.])(${MONTH})\\s*(?:(?:(?:[-–—－~～]|至(?!今)|到|to)\\s*)+|(?=至今))(${MONTH}|present|now|current|至今|今)(?![\\d%])`,
  "giu",
);

export function assertSingleEducationPeriod(text: string): void {
  const periods = new Set<string>();
  for (const match of text.matchAll(EDUCATION_RANGE)) {
    periods.add(`${normalize(match[1]!)}|${normalize(match[2]!)}`);
  }
  if (periods.size > 1) {
    throw new Error("检测到多个教育时间区间，请拆成独立教育经历后分别沉淀");
  }
}

/** One spelling for each month, so a period named twice is one period. */
function normalize(value: string): string {
  const year = /\d{4}/u.exec(value)?.[0];
  if (!year) return "present";
  const name = MONTH_NAMES.findIndex((month) => value.toLowerCase().startsWith(month));
  const month = name >= 0 ? name + 1 : Number(/\d{1,2}/u.exec(value.replace(year, ""))?.[0]);
  return `${year}-${String(month).padStart(2, "0")}`;
}
