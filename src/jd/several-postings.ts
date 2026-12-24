/** A text that holds several jobs, each with its own name and its own requirements. */
import { listedPostings } from "./listed-postings.js";
import { titleOnLine } from "./posting-identity.js";
import { hasRequirementSections, splitRequirementLines } from "./requirement-lines.js";

export interface PostingPart {
  title: string;
  text: string;
  /** The page the text was read from. */
  sourceUrl?: string;
}

const MAX_PARTS = 30;
/** What stands above the first job, such as the company, belongs to all of them unless it is long. */
const MAX_SHARED_LENGTH = 600;
const MAX_HEADING_LENGTH = 200;
const MAX_TITLE_LENGTH = 60;
const OTHER_JOBS = /^(?:(?:相似|相关|更多|推荐|热门|其他|其它|在招|猜你喜欢的?)(?:的)?(?:职位|岗位)|看过.{0,12}还看了|(?:similar|related|more|other|recommended|latest) (?:jobs|roles|openings|positions|vacancies|opportunities)\b.{0,40}|people also viewed|you (?:may|might) also (?:like|be interested in).{0,30})[:：]?$/iu;

const BULLET = /^\s*[-•·●*]\s/u;
/** "1、熟悉接口测试" ends like the name of a job and is a requirement. */
const ASKED = /^(?:负责|熟悉|熟练|精通|掌握|了解|具备|具有|拥有|参与|协助|配合|完成|编写|跟进|对接|担任|承担|从事|擅长|善于|制定|搭建|支持(?!工程师|专员)|有(?![机色限]))/u;

/** The heading above jobs that only stand beside the one that is described. */
export function isOtherJobsHeading(line: string): boolean {
  return line.length <= 80 && OTHER_JOBS.test(line.replace(/^#{1,6} +/u, "").trim());
}

/** One part per job, or none when the text describes a single one. */
export function splitPostings(rawText: string): PostingPart[] {
  const all = rawText.replace(/\r\n?/gu, "\n").split("\n");
  const end = all.findIndex(isOtherJobsHeading);
  const lines = (end < 0 ? all : all.slice(0, end)).filter((line, at, kept) => line.trim() || kept[at - 1]?.trim());
  const described = describedPostings(lines);
  return described.length ? described : listedPostings(lines);
}

/** Jobs that each come with requirements of their own. */
function describedPostings(lines: readonly string[]): PostingPart[] {
  const { described, saidBefore } = sectionsOf(lines);
  const names = lines.flatMap((line, at) => {
    // An entry of a list is a job only when it has the headings that the job above it had.
    const title = BULLET.test(line) && besideABullet(lines, at) && !saidBefore(at + 1) ? undefined : titleOnLine(line);
    return title && !ASKED.test(title) ? [{ title, at }] : [];
  });
  if (names.length < 2) return [];
  // A name that is said again before the requirements, or stands alone, does not begin a job. Read
  // from the end, so that such a name does not cut the job it stands in.
  let next = lines.length;
  const jobs = names.slice().reverse().filter(({ at }) => {
    if (!(described[at + 1]! < next)) return false;
    next = at;
    return true;
  }).reverse();
  if (new Set(jobs.map(({ title }) => title)).size < 2) return [];
  const start = jobs[0]!.at;
  const above = lines.slice(0, start).join("\n").trim();
  // Duties and requirements above the first name are a job whose name was not recognized. It must
  // neither get lost nor lend its requirements to the others.
  const unnamed = new Set(described.slice(0, start).filter((at) => at < start)).size > 1;
  const shared = !unnamed && above.length <= MAX_SHARED_LENGTH ? above : "";
  const parts = jobs.map(({ title, at }, index) => {
    const own = lines.slice(at, jobs[index + 1]?.at).join("\n").trim();
    return { title, text: shared ? `${shared}\n\n${own}` : own };
  });
  return [...(unnamed ? [{ title: firstLine(above), text: above }] : []), ...parts].slice(0, MAX_PARTS);
}

function firstLine(text: string): string {
  return text.split("\n", 1)[0]!.replace(/^#{1,6} +|\*\*/gu, "").trim().slice(0, MAX_TITLE_LENGTH);
}

function besideABullet(lines: readonly string[], at: number): boolean {
  return BULLET.test(lines[at - 1] ?? "") || BULLET.test(lines[at + 1] ?? "");
}

/**
 * For every line, where the next heading of requirements that says something has its first line;
 * and whether a line is a heading that stood above already. One pass, as this runs while typing.
 */
function sectionsOf(lines: readonly string[]) {
  const described = new Array<number>(lines.length + 2).fill(Infinity);
  const headings = lines.map((line) => line.trim().length > 0 && line.length <= MAX_HEADING_LENGTH && hasRequirementSections(line));
  let content = -1;
  for (let at = lines.length - 1; at >= 0; at -= 1) {
    const says = headings[at] ? countOf(lines[at]!) > 0 ? at : content : -1;
    described[at] = says >= 0 ? says : described[at + 1]!;
    if (lines[at]!.trim()) content = headings[at] ? -1 : at;
  }
  const first = new Map<string, number>();
  lines.forEach((line, at) => { if (headings[at] && !first.has(line.trim())) first.set(line.trim(), at); });
  return { described, saidBefore: (at: number) => Boolean(headings[at]) && first.get(lines[at]!.trim())! < at };
}

function countOf(text: string): number {
  const { required, preferred } = splitRequirementLines(text);
  return required.length + preferred.length;
}
