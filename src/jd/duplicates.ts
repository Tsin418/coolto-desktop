import type { JdDuplicate } from "./library-types.js";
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
  const others = existing.filter((jd) => jd.id !== excludeId);
  const text = squeeze(candidate.rawText);
  const url = comparableUrl(candidate.sourceUrl);
  const match = (reason: JdDuplicate["reason"], jd: JdIdentity | undefined): JdDuplicate | null =>
    jd ? { jdId: jd.id, title: jd.title, company: jd.company, reason } : null;
  return match("same_text", text ? others.find((jd) => squeeze(jd.rawText) === text) : undefined)
    ?? match("same_text", sameDescription(candidate, others))
    ?? match("same_url", url ? others.find((jd) => comparableUrl(jd.sourceUrl) === url && !anotherJobOfThePage(candidate, jd)) : undefined)
    ?? match("same_title_company", others.find((jd) => sameJobName(candidate, jd)));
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
function sameJobName(left: Pick<JdIdentity, "title" | "company">, right: Pick<JdIdentity, "title" | "company">): boolean {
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
  const url = comparableUrl(left);
  return url !== "" && url === comparableUrl(right);
}

function comparableUrl(value: string | null): string {
  try {
    const url = withoutTracking(new URL(value ?? ""));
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
    if (/^(?:from|ref|referrer|source|src|channel|share.*)$/iu.test(key)) kept.delete(key);
  }
  kept.sort();
  return kept.toString();
}

function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}
