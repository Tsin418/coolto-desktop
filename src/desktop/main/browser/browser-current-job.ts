import type { WebContents } from "electron";

import type { JdRecord } from "../../../api/types.js";
import { sameJobUrl } from "../../../jd/duplicates.js";

export interface SavedJobOfPage { jdId: string; title: string; company: string; url: string | null; resume?: { id: string; title: string } }
export type JobOfPages = (trail: readonly string[]) => Promise<SavedJobOfPage | undefined>;

/** Numbers and ids long enough to name one posting, on its own page as on the page of its form. */
const POSTING_ID = /\d{6,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/giu;

export function pageTrail(contents: WebContents | undefined, before: readonly string[] = []): string[] {
  if (!contents || contents.isDestroyed()) return [];
  const history = contents.navigationHistory;
  const own = history.getAllEntries().slice(0, history.getActiveIndex() + 1).map(({ url }) => url).reverse();
  return [...own, ...before].slice(0, 40);
}

/** The saved job behind the open form: one of the pages the user came from, the latest first. */
export function jobOfTrail(trail: readonly string[], saved: readonly JdRecord[]): JdRecord | undefined {
  for (const url of trail) {
    const job = saved.find((jd) => sameJobUrl(jd.sourceUrl, url)) ?? saved.find((jd) => formOf(jd.sourceUrl, url));
    if (job) return job;
  }
  return undefined;
}

/** ".../jobs/1234/apply" and "...?gh_jid=1234" lead to the form of ".../jobs/1234". */
function formOf(source: string | null, url: string): boolean {
  const ids = new Set(source?.match(POSTING_ID) ?? []);
  return ids.size > 0 && (url.match(POSTING_ID) ?? []).some((id) => ids.has(id));
}

export interface ResumeOfJob { id: string; title: string; jdId: string | null; status: string; updatedAt: string }

/** The resume made for this job; of several, the one changed last. */
export function resumeForJob(jdId: string, resumes: readonly ResumeOfJob[]): { id: string; title: string } | undefined {
  const latest = resumes.filter((resume) => resume.jdId === jdId && resume.status !== "archived")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  return latest && { id: latest.id, title: latest.title };
}
