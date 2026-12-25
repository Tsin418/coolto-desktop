import type { WebContents } from "electron";

import type { ApplyReferral } from "../../../apply/apply-types.js";

export interface SavedJobOfPage { jdId: string; title: string; company: string; url: string | null; resume?: { id: string; title: string }; referral?: ApplyReferral }
export type JobOfPages = (trail: readonly string[]) => Promise<SavedJobOfPage | undefined>;

const typedAt = new WeakMap<WebContents, number>();

/** Called before an address the user typed is opened: what was open until then did not lead to it. */
export function addressTyped(contents: WebContents | undefined): void {
  if (contents && !contents.isDestroyed()) typedAt.set(contents, contents.navigationHistory.getActiveIndex() + 1);
}

export function pageTrail(contents: WebContents | undefined, before: readonly string[] = []): string[] {
  if (!contents || contents.isDestroyed()) return [];
  const history = contents.navigationHistory;
  const at = history.getActiveIndex();
  const from = typedAt.get(contents);
  const typed = from !== undefined && from <= at;
  const own = history.getAllEntries().slice(typed ? from : 0, at + 1).map(({ url }) => url).reverse();
  return [...own, ...(typed ? [] : before)].slice(0, 40);
}

export interface ResumeOfJob { id: string; title: string; jdId: string | null; status: string; updatedAt: string }

/** The resume made for this job; of several, the one changed last. */
export function resumeForJob(jdId: string, resumes: readonly ResumeOfJob[]): { id: string; title: string } | undefined {
  const latest = resumes.filter((resume) => resume.jdId === jdId && resume.status !== "archived")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  return latest && { id: latest.id, title: latest.title };
}
