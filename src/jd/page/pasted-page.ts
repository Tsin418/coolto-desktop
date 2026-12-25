/**
 * The job on a whole page copied from a browser (Ctrl+A, Ctrl+C): where its description starts and
 * ends, without the menus above it and the other jobs, company pages and footer below. Read by rules
 * on this computer; what is not clear stays empty.
 */
import { payInPosting } from "../../apply/posting-delivery.js";
import { isPageButton, isRoleName, headingKind } from "../posting-vocabulary.js";
import { isOtherJobsHeading, splitPostings } from "../several-postings.js";
import { simplified } from "../posting-traditional.js";
import { headLayout } from "./head-layouts.js";
import { pastedNames } from "./pasted-page-names.js";

export interface PastedJob {
  rawText: string;
  title: string;
  company: string;
  location: string;
  /** The page's own words that the job takes no more applications. */
  closed?: string;
}

/** Words that only a job description heads a part with; a resume has "经历" and "Skills". */
const JD_HEADING = /^the role$|职责|要求|任职|职位描述|岗位描述|职位详情|岗位详情|职位介绍|岗位介绍|职位信息|岗位信息|工作内容|responsibilit|requirement|qualification|job description|about the (?:job|role|position)|what (?:you|we)|who you are/iu;
/** Nothing of the job comes after these. */
const END = /^(?:(?:相似|相关|推荐|热门|更多|其他|其它|在招)(?:的)?(?:职位|岗位|实习|工作)(?:推荐)?|(?:看过|浏览过).{0,14}(?:还看了|还投了).*|猜你喜欢.*|为你推荐.*|(?:boss ?)?(?:直聘)?安全提示|温馨提示.*|求职安全.{0,6}|竞争力分析|职位发布者|工商信息|公司基本信息|营业执照.*|more jobs|jobs you may (?:like|be interested in)|people also viewed|similar (?:jobs|searches|roles)|report (?:this )?job|set (?:job )?alert.*|apply for this (?:job|position|role)|powered by.*)(?:[:：].*)?$/iu;
const FOOTER = /©|版权所有|ICP\s*[备证]|公网安备|^copyright\b/iu;
/** Ends the job only when the job has said something already; some postings open with the company. */
const ABOUT_COMPANY = /^(?:(?:公司|企业)(?:介绍|简介|信息)|关于公司|about the company)$/iu;
/** Buttons and the card of the recruiter, which stand inside the job. */
const NOISE = /^(?:微信扫码分享|扫码分享|举报|分享|完善在线简历|上传附件简历|在线简历|附件简历|立即沟通|感兴趣|聊一聊|投简历|投个简历|投递简历|立即投递|申请职位|收藏|地图|查看地图|点击查看地图|查看全部|展开全部|收起|刚刚活跃|今日活跃|本周活跃|当前在线|在线|apply now|apply|save|share|show more(?: options)?|follow)$|^.{1,6}(?:女士|先生)$|·\s*(?:招聘者|招聘经理|招聘专员)$|^(?:HR|HRBP)\s*(?:·|$)/iu;
const CLOSED = /(?:职位|岗位)(?:现已|已经|已)(?:下线|下架|关闭|停止招聘|暂停招聘|结束)|已停止招聘|招聘已结束|no longer (?:accepting applications|available)|(?:job|position|posting) (?:is |has been )?(?:closed|filled|expired)|job has expired/iu;
const LEADING_LINES = 3;
const MAX_BEFORE_HEADING = 30;

export function isDescriptionHeading(line: string): boolean {
  const name = line.split(/[:：]/u)[0]!.trim();
  if (name.length > 40 || !JD_HEADING.test(simplified(name))) return false;
  const kind = headingKind(name);
  return kind !== undefined && kind !== "other" && kind !== "field";
}

/** undefined when the text is not a whole page, so that a description copied alone stays as it is. */
export function readPastedPage(text: string): PastedJob | undefined {
  const lines = text.replace(/\r\n?/gu, "\n").replace(/[\u00a0\u3000]/gu, " ").replace(/[\u200b-\u200d\ufeff]/gu, "")
    .split("\n").map((line) => line.trim()).filter(Boolean);
  // "职位信息" of a menu above the job's name heads no description.
  const layout = headLayout(lines);
  const headed = (after: number) => lines.findIndex((line, index) => index > after && isDescriptionHeading(line) && !isTab(lines, index) && !isPageTitle(lines, index));
  const below = layout?.strong ? headed(layout.at) : -1;
  const start = below < 0 ? headed(-1) : below;
  if (start < 0) return undefined;
  const closedAt = lines.findIndex((line, index) => index < start && line.length <= 60 && CLOSED.test(simplified(line)));
  // Below a closed job, what is described after "other jobs" is another one.
  const elsewhere = closedAt < 0 ? -1 : lines.findIndex((line, index) => index > closedAt && index < start && isOtherJobs(line));
  const others = elsewhere < 0 ? endOfOwnLines(lines, start) : elsewhere;
  const end = elsewhere < 0 ? endOfJob(lines, start, others) : elsewhere;
  const names = pastedNames(lines, Math.min(start, others), others);
  const from = names.titleAt ?? Math.max(0, start - LEADING_LINES);
  // A page shows menus above the job or other things below it; a copied description shows neither.
  if (!(from >= LEADING_LINES && start <= from + MAX_BEFORE_HEADING) && !layout?.strong && end === lines.length) return undefined;
  const first = names.titleAt === undefined ? from : from + 1;
  // What stands above the description under such a name is a tab, not a part of the job.
  const body = lines.slice(first, end).filter((line, index) => !isFurniture(line)
    && !(first + index < start && (isOtherJobs(line) || ABOUT_COMPANY.test(line) || isDescriptionHeading(line))));
  const rawText = assembled(names, body);
  // Several jobs on one page are chosen from, never cut down to one.
  if (splitPostings(rawText).length > 1) return undefined;
  return {
    rawText, title: names.title, company: names.company, location: names.location,
    ...(closedAt < 0 ? {} : { closed: lines[closedAt]! }),
  };
}

/** "职位详情" above the name of the job heads the page, not its description. */
function isPageTitle(lines: readonly string[], at: number): boolean {
  if (headingKind(lines[at]!.split(/[:：]/u)[0]!) !== "container") return false;
  const next = lines.findIndex((line, index) => index > at && isDescriptionHeading(line));
  return next > at && lines.slice(at + 1, Math.min(next, at + 6)).some((line) => isRoleName(line));
}

/** The tabs above a job name its parts again; no text follows such a name. */
function isTab(lines: readonly string[], at: number): boolean {
  return ABOUT_COMPANY.test(simplified(lines[at + 1] ?? "")) || lines.slice(at + 1, at + 3).some(isOtherJobs);
}

function isOtherJobs(line: string): boolean {
  const text = simplified(line);
  return END.test(text) || isOtherJobsHeading(text);
}

/** Copied buttons that stand side by side come as one line: "Apply Save". */
function isFurniture(line: string): boolean {
  const word = (text: string) => NOISE.test(simplified(text)) || isPageButton(text);
  return word(line) || line.split(/\s+/u).every(word);
}

/** Where other jobs and the footer begin; names are not read beyond this. */
function endOfOwnLines(lines: readonly string[], start: number): number {
  const at = lines.findIndex((line, index) => index > start && (isOtherJobs(line) || FOOTER.test(line)));
  return at < 0 ? lines.length : at;
}

function endOfJob(lines: readonly string[], start: number, others: number): number {
  const at = lines.findIndex((line, index) => index > start + 3 && index < others && ABOUT_COMPANY.test(simplified(line)));
  return at < 0 ? others : at;
}

/** Title, employer and pay at the top, where the rest of the app looks for them. */
function assembled(names: ReturnType<typeof pastedNames>, body: readonly string[]): string {
  const said = body.join("\n");
  const head = [
    ...(names.title ? [names.title] : []),
    ...(names.company && !said.includes(names.company) ? [names.company] : []),
    ...(names.pay && !(said.includes(names.pay) && payInPosting(said) === names.pay) ? [`薪资：${names.pay}`] : []),
  ];
  return [...head, ...body].join("\n").slice(0, 50_000);
}
