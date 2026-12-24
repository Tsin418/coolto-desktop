import type { JdRecord } from "../../../api/types.js";
import type { BrowserLocale } from "../../shared/types.js";
import type { BrowserHomeTaskSnapshot } from "./browser-home-page.js";

export interface HomeJob { title: string; company: string; url: string }

/** Sites people look for jobs on. Only their public front doors; nothing is said about what works there. */
const SITES: Record<"cn" | "world", Array<{ zh: string; en: string; url: string }>> = {
  cn: [
    { zh: "BOSS直聘", en: "BOSS Zhipin", url: "https://www.zhipin.com/" },
    { zh: "智联招聘", en: "Zhaopin", url: "https://www.zhaopin.com/" },
    { zh: "前程无忧", en: "51job", url: "https://www.51job.com/" },
    { zh: "猎聘", en: "Liepin", url: "https://www.liepin.com/" },
    { zh: "拉勾招聘", en: "Lagou", url: "https://www.lagou.com/" },
    { zh: "实习僧", en: "Shixiseng", url: "https://www.shixiseng.com/" },
  ],
  world: [
    { zh: "LinkedIn", en: "LinkedIn", url: "https://www.linkedin.com/jobs/" },
    { zh: "Indeed", en: "Indeed", url: "https://www.indeed.com/" },
    { zh: "Glassdoor", en: "Glassdoor", url: "https://www.glassdoor.com/Job/" },
    { zh: "Wellfound", en: "Wellfound", url: "https://wellfound.com/jobs" },
  ],
};
const SHOWN = 5;

export function jobSitesFor(locale: BrowserLocale): Array<{ name: string; url: string }> {
  const english = locale === "en-US";
  const sites = english ? [...SITES.world, ...SITES.cn] : [...SITES.cn, ...SITES.world];
  return sites.map(({ zh, en, url }) => ({ name: english ? en : zh, url }));
}

/** Saved jobs with a page of their own that no application was recorded for, the newest first. */
export function jobsToApplyTo(saved: readonly JdRecord[], applied: ReadonlyArray<{ jdId: string | null }>): HomeJob[] {
  const done = new Set(applied.map(({ jdId }) => jdId));
  return saved.filter((jd) => jd.status !== "archived" && !done.has(jd.id) && /^https?:\/\//iu.test(jd.sourceUrl ?? ""))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, SHOWN)
    .map((jd) => ({ title: jd.title.slice(0, 120), company: (jd.company ?? "").slice(0, 80), url: jd.sourceUrl! }));
}

/** What the page of a new tab shows besides the search. */
export interface BrowserHomeSources {
  homeTask: () => BrowserHomeTaskSnapshot | null;
  openTask: () => void;
  homeJobs: BrowserHomeJobs;
}

/** What the home page shows is ready before the page is asked for; it is looked up again on every return. */
export class BrowserHomeJobs {
  #jobs: readonly HomeJob[] = [];
  #source: () => Promise<readonly HomeJob[]> = async () => [];

  public constructor(private readonly changed: () => void = () => undefined) {}

  public connect(source: () => Promise<readonly HomeJob[]>): void { this.#source = source; }
  public list(): readonly HomeJob[] { return this.#jobs; }

  public async refresh(): Promise<void> {
    // Without a signed-in user there is nothing to show.
    const jobs = await this.#source().catch(() => []);
    if (JSON.stringify(jobs) === JSON.stringify(this.#jobs)) return;
    this.#jobs = jobs;
    this.changed();
  }
}

export const HOME_JOBS_CSS = `
  .block { display: grid; gap: 10px; }
  .block h2 { margin: 0; color: var(--quiet); font-size: 13px; font-weight: 600; }
  .sites { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .sites a, .jobs a { border-radius: 10px; background: var(--soft); color: inherit; text-decoration: none; }
  .sites a { display: block; padding: 9px 14px; font-size: 13px; }
  .jobs { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .jobs a { display: flex; align-items: baseline; gap: 10px; min-width: 0; padding: 11px 14px; font-size: 14px; }
  .jobs strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .jobs span { flex: none; max-width: 40%; margin-left: auto; overflow: hidden; color: var(--quiet); font-size: 13px;
    text-overflow: ellipsis; white-space: nowrap; }
  .sites a:hover, .jobs a:hover { background: var(--soft-hover); }
  .sites a:focus-visible, .jobs a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }`;

export function homeJobsMarkup(jobs: readonly HomeJob[], locale: BrowserLocale, escape: (value: string) => string): string {
  const english = locale === "en-US";
  const rows = jobs.map(({ title, company, url }) =>
    `<li><a href="${escape(url)}" title="${escape(title)}"><strong>${escape(title)}</strong><span>${escape(company)}</span></a></li>`).join("");
  const sites = jobSitesFor(locale).map(({ name, url }) => `<li><a href="${escape(url)}">${escape(name)}</a></li>`).join("");
  return `${rows ? `<section class="block"><h2>${english ? "Jobs you have not applied to yet" : "还没投的岗位"}</h2><ul class="jobs">${rows}</ul></section>` : ""}
    <section class="block"><h2>${english ? "Look for jobs" : "去找岗位"}</h2><ul class="sites">${sites}</ul></section>`;
}
