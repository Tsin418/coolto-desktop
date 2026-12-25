/**
 * Where recruiting systems and career sites put the name of a job: beside a line that only they
 * write. `strong` layouts are certain by that line; the others only help when nothing else names it.
 */
import { englishPlace } from "../posting-place-en.js";
import { headingKind, isPageButton, TRAILING_CITY, ZH_PLACES } from "../posting-vocabulary.js";

export interface HeadLayout {
  title: string;
  company?: string;
  location?: string;
  /** The line that holds the title. */
  at: number;
  strong: boolean;
}

/** Tags and buttons that stand between a title and its facts. */
const NOISE = /^(?:急|急招|热招|内推|新|分享|收藏|举报|申请职位|立即申请|投递|投递简历|apply(?: now| for this job)?|share(?: page)?)$/iu;
const TYPE = /^(?:full|part)[- ]?time$/iu;

type Rule = (lines: readonly string[], at: number) => Omit<HeadLayout, "strong"> | undefined;

/** The nearest line above that is no tag or button. */
function above(lines: readonly string[], at: number): number {
  let found = at - 1;
  while (found >= 0 && NOISE.test(lines[found]!)) found -= 1;
  return found;
}

function named(lines: readonly string[], at: number, location?: string, company?: string) {
  const title = lines[at] ?? "";
  const fits = title.length >= 2 && title.length <= 80 && !/[。！？!?]|[:：]$/u.test(title) && !isPageButton(title) && !headingKind(title);
  return fits ? { title, at, ...(location ? { location } : {}), ...(company ? { company } : {}) } : undefined;
}

const city = (value: string | undefined) => value && ZH_PLACES.test(value) ? value.trim() : undefined;
const labelled = (line: string | undefined) => /^工作地点\s*[:：]\s*(.{2,40})$/u.exec(line ?? "")?.[1];

/** "岗位[全职]——公司招聘岗位", with the job said twice. */
const repeated: Rule = (lines, at) => {
  const [, title = "", company = "", again] = /^(.{2,60}?)\[(?:全职|实习|兼职)\]——(.{2,40}?)招聘(.{2,60})$/u.exec(lines[at]!) ?? [];
  if (!title || title !== again) return undefined;
  const near = lines.slice(at + 1, at + 9).find((line) => ZH_PLACES.exec(line)?.index === 0 && line.length <= 20);
  return { title, company, at, ...(near ? { location: near } : {}) };
};

/** The same as a page draws it, one part a line. */
const split: Rule = (lines, at) => {
  if (lines[at] !== "[全职]" && lines[at] !== "[实习]" && lines[at] !== "[兼职]") return undefined;
  const title = lines[at - 1] ?? "";
  const [, company = "", again] = /^(.{2,40}?)招聘(.{2,60})$/u.exec(lines[at + 2] ?? "") ?? [];
  return lines[at + 1] === "——" && again === title ? { title, company, at: at - 1 } : undefined;
};

/** Workday says "<job> page is loaded" for screen readers. */
const loaded: Rule = (lines, at) => {
  const title = /^(.{2,120}) page is loaded$/u.exec(lines[at]!)?.[1];
  if (!title) return undefined;
  const label = lines.findIndex((line, index) => index > at && /^locations$/iu.test(line));
  const location = label > at && label < at + 12 ? lines[label + 1] : undefined;
  return { title, at: lines[at + 1] === title ? at + 1 : at, ...(location ? { location } : {}) };
};

/** "全职 | 产品类 | 北京市" below the title and its buttons. */
const bar: Rule = (lines, at) => /^(?:全职|兼职|实习)\s*[|｜]/u.test(lines[at]!)
  ? named(lines, above(lines, at), city(lines[at]!.split(/\s*[|｜]\s*/u).at(-1))) : undefined;

const referral: Rule = (lines, at) => {
  if (!/^推荐投递[-—－]/u.test(lines[at]!)) return undefined;
  const facts = lines.slice(at + 1, at + 5).map((line) => /^([^社校实全]{2,30}?)(?:社招|校招)/u.exec(line)?.[1]).find(Boolean);
  return named(lines, at - 1, city(facts));
};

/** "湖州社招全职职位 ID：…" on one line, or the city, "正式" and the category above the number. */
const numbered: Rule = (lines, at) => {
  if (!/职位\s*ID\s*[:：]/iu.test(lines[at]!)) return undefined;
  const same = /^(.{0,30}?)(?:社招|校招|实习)(?:全职|实习|兼职)?\s*职位/u.exec(lines[at]!);
  if (same) return named(lines, at - 1, city(same[1]) ?? /^\p{Script=Han}{2,4}$/u.exec(same[1]!)?.[0]);
  return /^(?:正式|实习)$/u.test(lines[at - 2] ?? "") ? named(lines, at - 4, city(lines[at - 3])) : undefined;
};

/** "社招-正式" below the title, or behind it on the same line. */
const campaign: Rule = (lines, at) => {
  const found = /^(.*?)\s*(?:社招-(?:正式|实习)|应届-(?:校园招聘|实习))$/u.exec(lines[at]!);
  const facts = lines.slice(at + 1, at + 4);
  if (!found || !facts.some((line) => /^(?:更新时间|工作地点)/u.test(line))) return undefined;
  const location = facts.map(labelled).find(Boolean);
  const own = found[1]!.trim();
  return own ? named([own], 0, location) && { title: own, at, ...(location ? { location } : {}) } : named(lines, at - 1, location);
};

const typed: Rule = (lines, at) => {
  const location = labelled(lines[at + 1]);
  return location && /^职位类型\s*[:：]/u.test(lines[at]!) ? named(lines, at - 1, location) : undefined;
};

/** The box to share a job stands below its title, which ends in the city. */
const shared: Rule = (lines, at) => {
  if (lines[at] !== "分享" || lines[at + 1] !== "分享岗位") return undefined;
  const found = named(lines, at - 1);
  const place = found && TRAILING_CITY.exec(found.title)?.[0];
  return found && place && place.length < found.title.length
    ? { ...found, title: found.title.slice(0, -place.length).trim(), location: place } : found;
};

/** "智能制造工程师5000-7000 | 辽宁省大连市 | 全职 | 不限" of campus job sites, with the employer above "单位性质". */
const campus: Rule = (lines, at) => {
  // Drawn as three lines: the title, its pay, then the terms.
  const terms = /^\|\s*([^|]{2,40}?)\s*\|\s*(?:全职|实习|兼职)\s*\|/u.exec(lines[at]!);
  if (terms && /^(?:\d{3,6}-\d{3,6}|面议)$/u.test(lines[at - 1] ?? "")) return named(lines, at - 2, terms[1]);
  const found = /^(.{2,60}?)\s*(?:\d{3,6}-\d{3,6}|面议)\s*\|\s*([^|]{2,40}?)\s*\|\s*(?:全职|实习|兼职)/u.exec(lines[at]!);
  if (!found) return undefined;
  const nature = lines.findIndex((line) => /^单位性质\s*[:：]/u.test(line));
  const company = nature > at ? lines[nature - 1] : undefined;
  return { title: found[1]!, location: found[2]!, at, ...(company && /公司|院|所|局|中心|学校/u.test(company) ? { company } : {}) };
};

/** "SUPPORT · HELSINKI · HYBRID" above the title. */
const teamLine: Rule = (lines, at) => {
  const found = /^[^·]{2,40} · ([^·]{2,40}) · (?:hybrid|remote|on[- ]?site|fully remote)$/iu.exec(lines[at]!);
  if (!found) return undefined;
  const place = found[1]!.toLowerCase().replace(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toUpperCase());
  return named(lines, at + 1, place);
};

/** "London, United KingdomBusiness /Full-Time /On-Site": the place runs into the department. */
const slashed: Rule = (lines, at) => {
  if (!/\/\s*(?:full|part)[- ]?time\s*\/\s*(?:on-?site|hybrid|remote)/iu.test(lines[at]!)) return undefined;
  const place = lines[at]!.split(/(?<=[\p{Ll}.])(?=\p{Lu}[\p{L}&, ]*\/)/u)[0]!.trim();
  return named(lines, at - 1, place !== lines[at] && englishPlace(place) ? place : undefined);
};

/** "Location", its value, "Employment Type": the head of an Ashby page. */
const fields: Rule = (lines, at) => lines[at] === "Location" && lines[at + 2] === "Employment Type"
  ? named(lines, at - 1, lines[at + 1]) : undefined;

/** An English title above its city, its hours or the word "Location". */
const plain: Rule = (lines, at) => {
  const [next = "", after = ""] = [lines[at + 1], lines[at + 2]];
  const place = englishPlace(next) === next && TYPE.test(after) ? next : undefined;
  if (!place && !TYPE.test(next) && !(next === "Location" && englishPlace(after))) return undefined;
  const title = lines[at]!;
  return /^[\p{Lu}(]/u.test(title) && title.split(/\s+/u).length >= 2 && title.split(/\s+/u).length <= 12 && !/[.:]$/u.test(title)
    && englishPlace(title) !== title ? named(lines, at, place ?? (next === "Location" ? after : undefined)) : undefined;
};

const STRONG: readonly Rule[] = [repeated, split, fields, loaded, referral, bar, numbered, campaign, typed, shared, campus, teamLine, slashed];

/** The first layout the lines above `end` follow; one that names two jobs names none. Marks are passed over. */
export function headLayout(text: readonly string[], end = text.length): HeadLayout | undefined {
  const lines = text.map((line) => line.replace(/^(?:## |- )/u, "").trim());
  for (const [rules, strong] of [[STRONG, true], [[plain], false]] as const) {
    for (const rule of rules) {
      const found = lines.slice(0, end).flatMap((_, at) => rule(lines, at) ?? []);
      if (new Set(found.map(({ title }) => title)).size === 1) return { ...found[0]!, strong };
    }
  }
  return undefined;
}
