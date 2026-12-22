import type { JdDuplicate } from "./library-types.js";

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
    ?? match("same_url", url ? others.find((jd) => comparableUrl(jd.sourceUrl) === url) : undefined)
    ?? match("same_title_company", name ? others.find((jd) => jobName(jd) === name) : undefined);
}

/** Two companies may use one job title, so a title without its company proves nothing. */
function jobName(jd: Pick<JdIdentity, "title" | "company">): string {
  const [title, company] = [squeeze(jd.title), squeeze(jd.company ?? "")];
  return title && company ? `${company}\n${title}` : "";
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
