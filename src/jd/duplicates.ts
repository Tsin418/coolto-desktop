import type { JdDuplicate } from "./library-types.js";
import { readJdTextHints } from "./posting-identity.js";
import { LEADING_CITY, TRAILING_CITY } from "./posting-vocabulary.js";
import { splitRequirementLines } from "./requirement-lines.js";
import { withoutTracking } from "./source.js";

/** Fewer lines than this are shared by many jobs of one title. */
const MIN_SHARED_LINES = 3;
/** Without its city a name this short is any bank ("银行") or university ("大学"). */
const ANY_COMPANY_LENGTH = 2;
/** "呼和浩特市" */
const LONGEST_CITY = 5;

export interface JdIdentity {
  id: string;
  title: string;
  company: string | null;
  rawText: string;
  sourceUrl: string | null;
}

/** The saved job this one most likely repeats. A match is only pointed out, never refused. */
export function findDuplicateJd(
  candidate: Omit<JdIdentity, "id">,
  existing: readonly JdIdentity[],
  excludeId?: string,
): JdDuplicate | null {
  const here = pageOf(candidate.sourceUrl);
  const text = squeeze(candidate.rawText);
  const match = (reason: JdDuplicate["reason"], jd: JdIdentity | undefined): JdDuplicate | null => {
    if (!jd) return null;
    const there = pageOf(jd.sourceUrl);
    const page = here.key && here.key === there.key ? "same" as const : isAnotherPosting(here, there) ? "another" as const : undefined;
    return { jdId: jd.id, title: jd.title, company: jd.company, reason, ...(page ? { page } : {}), ...(jd.rawText.trim() ? {} : { withoutText: true as const }) };
  };
  const others = existing.filter((jd) => jd.id !== excludeId);
  const elsewhere = new Set(others.filter((jd) => isAnotherPosting(here, pageOf(jd.sourceUrl))));
  // One text may stand on two pages of a site. The saved job of this very page comes first.
  const sameText = (jds: readonly JdIdentity[]) => match("same_text", (text ? jds.find((jd) => squeeze(jd.rawText) === text) : undefined) ?? sameDescription(candidate, jds));
  return match("same_text", here.key && text ? others.find((jd) => jobUrlKey(jd.sourceUrl) === here.key && squeeze(jd.rawText) === text) : undefined)
    ?? sameText(others.filter((jd) => !elsewhere.has(jd)))
    ?? match("same_url", here.key ? others.find((jd) => jobUrlKey(jd.sourceUrl) === here.key && !anotherJobOfThePage(candidate, jd)) : undefined)
    ?? sameText([...elsewhere])
    ?? match("same_title_company", others.find((jd) => sameJobName(candidate, jd) && !isElsewhere(candidate.rawText, jd.rawText)));
}

/** One role in two cities is two jobs, as far as both postings name their city. */
function isElsewhere(left: string, right: string): boolean {
  const [here, there] = [left, right].map((text) => squeeze(readJdTextHints(text).location ?? "").replace(/市$/u, ""));
  return Boolean(here && there) && !here!.includes(there!) && !there!.includes(here!);
}

interface PageOfJob { key: string; host: string; page: string }

function pageOf(address: string | null): PageOfJob {
  const key = jobUrlKey(address);
  const [host = "", ...rest] = key.split(/(?=[/?#])/u);
  return { key, host, page: rest.filter((part) => !part.startsWith("?")).join("") };
}

/** One site, two pages that each carry a number of their own. */
function isAnotherPosting(left: PageOfJob, right: PageOfJob): boolean {
  return left.host === right.host && left.page !== right.page && /\d/u.test(left.page) && /\d/u.test(right.page);
}

/** Copied on another day, a page says "active today" elsewhere; what it asks for is unchanged. */
function sameDescription(candidate: Omit<JdIdentity, "id">, others: readonly JdIdentity[]): JdIdentity | undefined {
  const title = squeeze(candidate.title);
  const asked = ({ rawText }: Pick<JdIdentity, "rawText">) => {
    const { required, preferred } = splitRequirementLines(rawText);
    return [...required, ...preferred].map(squeeze);
  };
  const lines = title ? asked(candidate) : [];
  if (lines.length < MIN_SHARED_LINES) return undefined;
  return others.find((jd) => squeeze(jd.title) === title && !(candidate.company && jd.company && !sameCompany(candidate.company, jd.company))
    && asked(jd).join("\n") === lines.join("\n"));
}

/** One page may describe several jobs: another name, and not one requirement in common. */
function anotherJobOfThePage(candidate: Omit<JdIdentity, "id">, saved: JdIdentity): boolean {
  const [left, right] = [squeeze(candidate.title), squeeze(saved.title)];
  if (!left || !right || left.includes(right) || right.includes(left)) return false;
  const [mine, theirs] = [candidate, saved].map(({ rawText }) => {
    const { required, preferred } = splitRequirementLines(rawText);
    return [...required, ...preferred].map(squeeze);
  }) as [string[], string[]];
  return mine.length > 0 && theirs.length > 0 && !mine.some((line) => theirs.includes(line));
}

/** Two companies may use one job title, so a title without its company proves nothing. */
export function sameJobName(left: Pick<JdIdentity, "title" | "company">, right: Pick<JdIdentity, "title" | "company">): boolean {
  const title = squeeze(left.title);
  return title !== "" && title === squeeze(right.title) && sameCompany(left.company ?? "", right.company ?? "");
}

/** "上海银行" and "北京银行" are two employers: a city may be missing on one side, never differ. */
function sameCompany(left: string, right: string): boolean {
  const [one, other] = [companyName(left), companyName(right)];
  return one.core !== "" && one.core === other.core && (!one.city || !other.city || one.city === other.city);
}

/** Whether the posting itself names the company, in its short or registered form. */
export function namesCompany(rawText: string, company: string): boolean {
  const { city, core } = companyName(company);
  const text = squeeze(rawText);
  if (city && core.length <= ANY_COMPANY_LENGTH) return text.includes(`${city}${core}`) || text.includes(`${city}市${core}`);
  for (let at = text.indexOf(core); at >= 0; at = text.indexOf(core, at + 1)) {
    const other = TRAILING_CITY.exec(text.slice(Math.max(0, at - LONGEST_CITY), at))?.[0].replace(/市$/u, "");
    if (!city || !other || other === city) return true;
  }
  return false;
}

/** "深圳青橙数科有限公司" on one page is "青橙数科" on the next, and "Acme Ltd." is "Acme". */
function companyName(value: string): { city: string; core: string } {
  const name = squeeze(value.replace(/[\s,]+(?:inc|ltd|limited|llc|corp|corporation|gmbh|plc)\.?\s*$/iu, ""));
  const short = name.replace(/\([^()]*\)/gu, "").replace(/(?:股份|有限|责任)*公司$/u, "");
  const city = LEADING_CITY.exec(short)?.[0] ?? "";
  const core = short.slice(city.length);
  return core.length >= 2 ? { city: city.replace(/市$/u, ""), core } : { city: "", core: name };
}

/** Two links to one job, whatever they count about the visitor. */
export function sameJobUrl(left: string | null, right: string | null): boolean {
  const key = jobUrlKey(left);
  return key !== "" && key === jobUrlKey(right);
}

/** "1971234567.shtml", "3f1a9c0b2d7e~.html": a page of its own; what follows the "?" is about the visit. */
const PAGE_OF_ONE_JOB = /(?:\d{6}|(?:\d+[a-z_~-]+){4}).*\.s?html?$/iu;
const LONGEST_PAGE_NAME = 200;

/** Equal for all links to one job; "" when there is no address. */
export function jobUrlKey(value: string | null): string {
  try {
    const url = withoutTracking(new URL(value ?? ""));
    const page = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
    if (page.length <= LONGEST_PAGE_NAME && PAGE_OF_ONE_JOB.test(page)) url.search = "";
    // A page that is one program names its job after the "#": "…/40123#/job/5d1c", "#/detail?id=7".
    const [, route = "", query = ""] = /^(#!?\/[^?]+)(?:\?(.*))?$/u.exec(url.hash) ?? [];
    return `${url.host.replace(/^www\./u, "")}${url.pathname.replace(/\/+$/u, "")}?${jobParameters(url.search)}${route}?${jobParameters(query)}`;
  } catch {
    return "";
  }
}

/** What is left of a query without the words about where the visitor came from. */
function jobParameters(query: string): string {
  const url = new URL("https://page.invalid/");
  url.search = query;
  const kept = new URLSearchParams(withoutTracking(url).search);
  for (const key of [...kept.keys()]) {
    if (/^(?:from|ref|referrer|source|src|channel|share.*|ebp|pcm|tk|vjs)$/iu.test(key)) kept.delete(key);
  }
  kept.sort();
  return kept.toString();
}

function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}
