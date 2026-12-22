import type { JdDuplicate } from "./library-types.js";
import { LEADING_CITY } from "./posting-vocabulary.js";
import { splitRequirementLines } from "./requirement-lines.js";

/** Fewer lines than this are shared by many jobs of one title. */
const MIN_SHARED_LINES = 3;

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
  const name = jobName(candidate);
  const match = (reason: JdDuplicate["reason"], jd: JdIdentity | undefined): JdDuplicate | null =>
    jd ? { jdId: jd.id, title: jd.title, company: jd.company, reason } : null;
  return match("same_text", text ? others.find((jd) => squeeze(jd.rawText) === text) : undefined)
    ?? match("same_text", sameDescription(candidate, others))
    ?? match("same_url", url ? others.find((jd) => comparableUrl(jd.sourceUrl) === url) : undefined)
    ?? match("same_title_company", name ? others.find((jd) => jobName(jd) === name) : undefined);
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
  return others.find((jd) => squeeze(jd.title) === title && asked(jd).join("\n") === lines.join("\n"));
}

/** Two companies may use one job title, so a title without its company proves nothing. */
function jobName(jd: Pick<JdIdentity, "title" | "company">): string {
  const [title, company] = [squeeze(jd.title), companyCore(jd.company ?? "")];
  return title && company ? `${company}\n${title}` : "";
}

/** Whether the posting itself names the company, in its short or registered form. */
export function namesCompany(rawText: string, company: string): boolean {
  return squeeze(rawText).includes(companyCore(company));
}

/** "深圳青橙数科有限公司" on one page is "青橙数科" on the next, and "Acme Ltd." is "Acme". */
function companyCore(value: string): string {
  const name = squeeze(value.replace(/[\s,]+(?:inc|ltd|limited|llc|corp|corporation|gmbh|plc)\.?\s*$/iu, ""));
  const core = name.replace(/\([^()]*\)/gu, "").replace(/(?:股份|有限|责任)*公司$/u, "").replace(LEADING_CITY, "");
  return core.length >= 2 ? core : name;
}

function comparableUrl(value: string | null): string {
  try {
    const url = new URL(value ?? "");
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.*|spm|from|ref|source|share.*)$/iu.test(key)) url.searchParams.delete(key);
    }
    return `${url.host}${url.pathname.replace(/\/+$/u, "")}?${url.searchParams.toString()}`;
  } catch {
    return "";
  }
}

function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}
