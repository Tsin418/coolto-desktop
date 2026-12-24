/** How many years of work a posting asks for at least; null when it does not say. */
const COUNT = "(\\d{1,2}|[一二两三四五六七八九十])";
const RANGE = "(?:\\s*[-–—~～至到]\\s*\\d{1,2})?";
const ASKED: readonly RegExp[] = [
  new RegExp(`${COUNT}${RANGE}\\s*年(?:及)?(?:以上|左右|\\+)?[^。；;\\n]{0,20}?经[验历]`, "gu"),
  new RegExp(`(?:经验|年限)[^。；;，,\\n\\d]{0,8}?${COUNT}${RANGE}\\s*年`, "gu"),
  new RegExp(`${COUNT}${RANGE}\\s*年(?:及)?以上[^。；;\\n]{0,12}(?:开发|工作|从业|运营|设计|管理|研发)`, "gu"),
  /(\d{1,2})\s*\+?\s*(?:(?:[-–—]|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)\b['’]?(?:\s+of)?[^.;\n]{0,60}?\bexperience/giu,
  /\bexperience\b[^.;\n\d]{0,24}?(\d{1,2})(?:\s*(?:[-–—]|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b/giu,
];
/** In the name of a job the figure stands alone: "Java（3-5年）". */
const IN_TITLE = /(\d{1,2})\s*(?:[-–~]\s*\d{1,2}\s*年|年以上)|(\d{1,2})\+\s*(?:years?|yrs?)/iu;
const NONE = /经验不限|不限经验|无需经验|应届|在校生|no experience (?:required|needed)|entry[\s-]level/iu;
const WISHED = /优先|加分|更佳|preferred|\ba plus\b|nice to have/iu;
/** A company tells how long it has been around in the words a posting asks for experience with. */
const ITSELF = /深耕|成立|创立|创办|\bfounded\b|\bin business\b|(?:公司|团队|我们)[^。，,]{0,8}?(?:拥有|积累|有)[^。]{0,6}?\d+\s*年|\b(?:we|our (?:team|company|firm)) (?:has|have|bring)\b[^.]{0,24}?\d+\+? years/iu;
const OF_YOU = /你|您|候选|应聘|要求|需|\byou\b/iu;
const DIGITS: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
/** A company's own age is not asked of anybody. */
const MOST = 15;

export function requiredYears(title: string, text: string): number | null {
  const named = IN_TITLE.exec(title);
  if (named) return Number(named[1] ?? named[2]);
  const found: number[] = [];
  for (const line of text.split(/[\n。；;]/u)) {
    if (WISHED.test(line) || (ITSELF.test(line) && !OF_YOU.test(line))) continue;
    for (const pattern of ASKED) {
      for (const [, figure = ""] of line.matchAll(pattern)) {
        const years = DIGITS[figure] ?? Number(figure);
        if (years > 0 && years <= MOST) found.push(years);
      }
    }
  }
  // "3 年开发经验，1 年团队经验" asks for three.
  if (found.length) return Math.max(...found);
  return NONE.test(`${title}\n${text}`) ? 0 : null;
}
