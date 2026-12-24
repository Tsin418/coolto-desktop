import type { WebContents } from "electron";

import { postingParams } from "../../../browser/posting-params.js";
import type { SavedJobOfPage } from "./browser-current-job.js";
import { hasOtherIds, isSameSite, jobIdsOf, namesAnotherJob } from "./browser-form-other.js";
import { looksLikeApplicationForm, type FormPageFacts } from "./browser-form-page.js";

export interface FormTabSearch {
  /** The open web pages, the one used last first. */
  tabs: ReadonlyArray<{ tabId: string; contents: WebContents }>;
  read(contents: WebContents): Promise<FormPageFacts>;
  trail(tabId: string): string[];
  jobOfPage(trail: readonly string[]): Promise<SavedJobOfPage | undefined>;
  job: { jdId: string; url: string };
}

/**
 * The tab that already shows the form of this job. `sure`: it came from the job's page, or its address
 * names the job. Otherwise a form of the same site is only shown to the user, who decides.
 */
export async function findFormTab(search: FormTabSearch): Promise<{ tabId: string; sure: boolean } | undefined> {
  let named: string | undefined;
  let unsure: string | undefined;
  for (const { tabId, contents } of search.tabs) {
    if (contents.isDestroyed() || contents.isLoading()) continue;
    const facts = await search.read(contents).catch(() => undefined);
    if (!facts || !looksLikeApplicationForm(facts)) continue;
    const job = await search.jobOfPage(search.trail(tabId)).catch(() => undefined);
    if (job?.jdId === search.job.jdId) return { tabId, sure: true };
    if (job || !isSameSite(search.job.url, facts.url) || namesAnotherJob(search.job.url, facts.url)) continue;
    if (namesTheJob(search.job.url, facts.url)) named ??= tabId;
    else unsure ??= tabId;
  }
  if (named) return { tabId: named, sure: true };
  return unsure ? { tabId: unsure, sure: false } : undefined;
}

/** The form's address goes on from the job's, or carries the same number of the posting. */
function namesTheJob(job: string, form: string): boolean {
  const path = (url: string) => new URL(url).pathname.replace(/\/+$/u, "");
  if (hasOtherIds(job, form)) return false;
  const named = postingParams(form);
  // `/detail?id=5` is the page of every job: only the number says which one the form is for.
  const whole = [...postingParams(job).keys()].every((key) => named.has(key));
  if (whole && path(job).split("/").length > 2 && path(form).startsWith(`${path(job)}/`)) return true;
  const known = jobIdsOf(job);
  return [...jobIdsOf(form)].some(([key, value]) => known.get(key) === value);
}
