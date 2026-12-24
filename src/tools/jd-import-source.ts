import { withoutHostBlocks } from "../agent/internal-prompt.js";
import type { BrowserPageReader } from "../browser/types.js";
import { postingInOpenPage } from "../jd/page/open-page-job.js";
import { DESCRIBES_SEVERAL } from "../jd/page/page-problem.js";
import { readJobPage } from "../jd/page/read-job-page.js";
import { hasRequirementSections, readJdTextHints } from "../jd/requirement-lines.js";
import { splitPostings } from "../jd/several-postings.js";
import { normalizeJdSourceUrl, type JdSourceKind } from "../jd/source.js";

/** Where the host itself can take the text of a posting from. */
export interface JobTextSources {
  /** What the user wrote or pasted in this chat, oldest first. */
  messages?(): readonly string[];
  page?: BrowserPageReader;
  readLink?: typeof readJobPage;
  /** A mail in the chat closes pages and links, and a background task has rules of its own. */
  mayUse?(tool: "extract_page" | "fetch_public_https_text"): boolean;
}

export interface HostJobText {
  rawText: string;
  title?: string;
  company?: string;
  location?: string;
  kind: JdSourceKind;
  sourceUrl: string | null;
  notice?: string;
}

export interface JobTextRequest {
  source: "message" | "page" | "link";
  title?: string | undefined;
  sourceUrl?: string | undefined;
}

const MAX_LENGTH = 50_000;
const REQUEST = /^(?:请|帮|麻烦|把|我想|我要|保存|分析|匹配|看看|看下|看一下|根据|按照?|为)(?=.*(?:岗位|职位|JD|简历|匹配|投递)).{2,60}$/iu;
const CLOSED = "现在不能读取网页或链接。请用户粘贴岗位正文。";

/** One text per job. The model never copies a posting, so nothing in it is lost or reworded. */
export async function hostJobTexts(
  request: JobTextRequest, sources: JobTextSources, signal?: AbortSignal,
): Promise<HostJobText[]> {
  const read = { message: fromMessage, page: fromPage, link: fromLink }[request.source];
  const found = await read(request, sources, signal);
  return jobsIn({ ...found, rawText: found.rawText.slice(0, MAX_LENGTH) }, request.title);
}

function fromMessage({ title }: JobTextRequest, sources: JobTextSources): HostJobText {
  const texts = (sources.messages?.() ?? []).map((text) => withoutRequest(withoutHostBlocks(text))).reverse();
  const naming = title ? texts.filter((text) => squeeze(text).includes(squeeze(title))) : [];
  const text = (naming.length ? naming : texts).find(hasRequirementSections)
    ?? naming.toSorted((left, right) => right.length - left.length)[0];
  if (!text) {
    throw new Error("用户发来的文字里没有找到这个岗位的正文。title 请照抄原文；正文在附件或图片里时，用 rawText 传入");
  }
  const { sourceUrl, ...names } = readJdTextHints(text);
  return { rawText: text, kind: "pasted", sourceUrl: linkOrNull(sourceUrl), ...names };
}

async function fromPage(_request: JobTextRequest, sources: JobTextSources): Promise<HostJobText> {
  if (!sources.page || sources.mayUse?.("extract_page") === false) throw new Error(CLOSED);
  const job = postingInOpenPage(await sources.page.readActivePage());
  if (!job) throw new Error("当前网页上没有认出岗位描述。请用户打开岗位的详情页，或直接粘贴正文");
  return named(job, "browser");
}

async function fromLink(
  { sourceUrl }: JobTextRequest, sources: JobTextSources, signal?: AbortSignal,
): Promise<HostJobText> {
  if (sources.mayUse?.("fetch_public_https_text") === false) throw new Error(CLOSED);
  if (!sourceUrl) throw new Error("source=link 时要在 sourceUrl 里给出用户发来的链接");
  const job = await (sources.readLink ?? readJobPage)(sourceUrl, { signal });
  if (job.jobs) {
    throw new Error(`${job.notice ?? "这个页面有多个岗位"}。用 fetch_public_https_text 读出列表，再请用户选择`);
  }
  return named(job, "imported");
}

/** A page leaves a name empty when it does not state it clearly. */
function named(
  job: { rawText: string; title: string; company: string; location: string; sourceUrl: string; notice?: string },
  kind: JdSourceKind,
): HostJobText {
  const { rawText, title, company, location, sourceUrl, notice } = job;
  return {
    rawText, kind, sourceUrl: linkOrNull(sourceUrl), ...(title ? { title } : {}), ...(company ? { company } : {}),
    ...(location ? { location } : {}), ...(notice ? { notice } : {}),
  };
}

/** The job that was asked for, or every job of the text when none was named. */
function jobsIn(text: HostJobText, title: string | undefined): HostJobText[] {
  const parts = splitPostings(text.rawText);
  if (!parts.length) return [text];
  const exact = title ? parts.filter((part) => squeeze(part.title) === squeeze(title)) : parts;
  const wanted = exact.length ? exact : parts.filter((part) => alike(part.title, title!));
  if (!wanted.length) {
    throw new Error(`这段文字里有几个岗位：${parts.map((part) => `「${part.title}」`).join("")}。` +
      "title 请照抄其中一个，或不传 title 一次准备全部");
  }
  // A page belongs to one employer. What a message says beside one job is not true of the next.
  const company = text.kind === "pasted" ? undefined : text.company;
  const { notice, title: _title, company: _company, location: _location, ...rest } = text;
  return wanted.map((part) => {
    const { sourceUrl: _link, ...own } = readJdTextHints(part.text);
    return { ...rest, ...(notice && notice !== DESCRIBES_SEVERAL ? { notice } : {}), ...(company ? { company } : {}), ...own,
      title: part.title, rawText: part.text };
  });
}

/** "帮我保存这个岗位：" above a posting is not part of it. */
function withoutRequest(text: string): string {
  const [first = "", ...rest] = text.trimStart().split("\n");
  return REQUEST.test(first.trim()) && rest.some((line) => line.trim()) ? rest.join("\n").trim() : text.trim();
}

function linkOrNull(value: string | undefined): string | null {
  try { return normalizeJdSourceUrl(value); } catch { return null; }
}

function alike(left: string, right: string): boolean {
  const [one, other] = [squeeze(left), squeeze(right)];
  return one.includes(other) || other.includes(one);
}

function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}
