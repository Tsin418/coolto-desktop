/** A text that holds several jobs, each with its own name and its own requirements. */
import { sameJobName } from "./duplicates.js";
import { listedPostings } from "./listed-postings.js";
import { kindOf, layOut, MAX_POSTINGS } from "./message-layout.js";
import { belongsToAJob, messagePostings, nameOf } from "./message-postings.js";
import { labelledCompany, readJdTextHints, titleOnLine } from "./posting-identity.js";
import { ASKED, atLabels } from "./posting-lines.js";
import { readShortLine } from "./posting-short-line.js";
import { hasRequirementSections, splitRequirementLines } from "./requirement-lines.js";

export interface PostingPart {
  title: string;
  text: string;
  /** The page the text was read from. */
  sourceUrl?: string;
}

export { MAX_POSTINGS };
/** What the box for a job description holds; the rest of a longer text is cut off when it is pasted. */
export const LONGEST_TEXT = 50_000;
/** What stands above the first job, such as the company, belongs to all of them unless it is long. */
const MAX_SHARED_LENGTH = 600;
const MAX_HEADING_LENGTH = 200;
/** "猎头Amy 10:22", "王HR 昨天 21:15": who sent a message and when, in a copied chat. */
const SENDER = /^[\p{L}\p{N}_\-· ]{1,20}[\s:：]+(?:(?:\d{4}[-/年.])?\d{1,2}[-/月.]\d{1,2}日?\s+|(?:昨天|今天|前天|上午|下午|(?:星期|周).)\s*)*\d{1,2}:\d{2}(?::\d{2})?$/u;
const OTHER_JOBS = /^(?:(?:相似|相关|更多|推荐|热门|其他|其它|在招|猜你喜欢的?)(?:的)?(?:职位|岗位)|看过.{0,12}还看了|(?:校招|社招|实习|职位|岗位|文章)推荐|(?:推荐阅读|相关文章|热门文章)|(?:similar|related|more|other|recommended|latest) (?:jobs|roles|openings|positions|vacancies|opportunities)\b.{0,40}|people also viewed|you (?:may|might) also (?:like|be interested in).{0,30})[:：]?$/iu;

const BULLET = /^\s*[-•·●*]\s/u;
/** A line that says how to send the application, not what a job asks for. */
const HOW_TO_APPLY = /[a-z0-9._%+-]@[a-z0-9-]+\.[a-z]|简历.{0,12}(?:发送|发至|发到|投递|投至)|投递(?:邮箱|方式|链接|地址)|邮件(?:标题|主题)|网申(?:链接|地址|截止)|(?:投递|报名|申请)截止|send (?:us )?(?:your )?(?:cv|resume)|apply (?:via|at|to|by)\b/iu;
/** The heading above jobs that only stand beside the one that is described. */
export function isOtherJobsHeading(line: string): boolean {
  return line.length <= 80 && OTHER_JOBS.test(line.replace(/^#{1,6} +/u, "").trim());
}

/** One part per job, or none when the text describes a single one. */
export function splitPostings(rawText: string): PostingPart[] {
  const all = rawText.replace(/\r\n?/gu, "\n").split("\n");
  const end = all.findIndex(isOtherJobsHeading);
  const lines = (end < 0 ? all : all.slice(0, end)).flatMap((line) => SENDER.test(line.trim()) ? [""] : atLabels(line))
    .filter((line, at, kept) => line.trim() || kept[at - 1]?.trim());
  const sent = messagePostings(lines);
  if (sent.length) return sent;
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
  const oneName = new Set(jobs.map(({ title }) => shortened(title))).size < 2;
  if (jobs.length < 2) return [];
  const start = jobs[0]!.at;
  const above = lines.slice(0, start).join("\n").trim();
  // Duties and requirements above the first name are a job whose name was not recognized. It must
  // neither get lost nor lend its requirements to the others.
  const unnamed = new Set(described.slice(0, start).filter((at) => at < start)).size > 1
    || lines.slice(0, start).some((line) => Boolean(readShortLine(line)));
  // Pay, a link or a job's name above the first job is not something all of them share.
  const shared = !unnamed && above.length <= MAX_SHARED_LENGTH ? sharedOf(above) : "";
  const blocks = layOut(lines, jobs.map(({ at }) => at), unnamed ? start : 0);
  const owns = blocks.map(({ from }, index) => lines.slice(from, blocks[index + 1]?.from).join("\n").trim());
  const below = saidBelowAll(owns);
  const parts = jobs.map(({ title }, index) => ({ title,
    text: [sharedWith(shared, blocks[index]!.shared), owns[index]!, index < jobs.length - 1 ? below : ""].filter(Boolean).join("\n\n") }));
  // Jobs of one name are several only when each says a company, or a city of that company, of its own.
  if (oneName) {
    const companies = parts.map(({ text }) => labelledCompany(text));
    const jobs = parts.map(({ title, text }, index) => ({ title, company: companies[index] ?? null, place: readJdTextHints(text).location ?? "" }));
    const isTold = (job: typeof jobs[number], at: number): boolean =>
      Boolean(job.company) && !jobs.some((other, index) => index < at && other.place === job.place && sameJobName(job, { ...other, title: job.title }));
    if (!jobs.every(isTold)) return [];
  }
  return [...(unnamed ? [{ title: nameOf(above.split("\n", 1)[0]!), text: above }] : []), ...parts].slice(0, MAX_POSTINGS);
}

/** "Vice President, …" and "VP, …" name one job. */
function shortened(title: string): string {
  return title.toLowerCase().replace(/vice president/gu, "vp").replace(/senior/gu, "sr").replace(/[.,\s]+/gu, " ").trim();
}

export function sharedOf(above: string): string {
  return above.split("\n").filter((line) => !belongsToAJob(line)).join("\n").trim();
}

/** How to apply, written once under the last job: it holds for all of them unless a job says its own. */
function saidBelowAll(owns: readonly string[]): string {
  if (owns.slice(0, -1).some((own) => HOW_TO_APPLY.test(own))) return "";
  const last = owns.at(-1)!.split("\n");
  let from = last.length;
  while (from > 1 && (!last[from - 1]!.trim() || HOW_TO_APPLY.test(last[from - 1]!))) from -= 1;
  return last.slice(from).join("\n").trim();
}

/** Prose above the jobs holds for all of them; a company or a place only where the layout says so. */
function sharedWith(above: string, stated: readonly string[]): string {
  const prose = above.split("\n").filter((line) => !kindOf(line) && !stated.includes(line)).join("\n").trim();
  return [stated.join("\n"), prose].filter(Boolean).join("\n");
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
