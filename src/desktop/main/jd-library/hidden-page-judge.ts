/** What a page opened in the background shows, told by the rules of the built-in browser. */
import type { PageSnapshot } from "../../../browser/types.js";
import type { JobPage } from "../../../jd/page/job-page-types.js";
import { jobsInOpenPage, pageOf, type PageLink } from "../../../jd/page/open-page.js";
import { IS_A_LIST, LEADS_TO_LIST, whyNoJob, type JobPageProblem } from "../../../jd/page/page-problem.js";
import { linkOf } from "../../../jd/page/read-job-page.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";

export type Seen =
  | { kind: "job" | "prose" | "list"; page: JobPage }
  | { kind: "nothing"; problem: JobPageProblem };

export function judgeHiddenPage(asked: URL, snapshot: PageSnapshot, links: readonly PageLink[]): Seen {
  const opened = pageOf(snapshot, links);
  if (!opened) return { kind: "nothing", problem: "script" };
  const { job, jobs } = jobsInOpenPage(snapshot, links);
  const hasRequirements = Boolean(job && job.required.length + job.preferred.length);
  // Beside several other jobs, a text without a name of its own is a list, as for a fetched page.
  if (job && hasRequirements && (job.title || !jobs.length)) return { kind: "job", page: { ...job, sourceUrl: addressOf(asked, opened.url, job.sourceUrl) } };
  const hasPassword = snapshot.formFields.some(({ inputType }) => inputType === "password");
  const problem = whyNoJob({ ...opened.page, hasPassword }, opened.url);
  if ((problem === "login" || problem === "captcha") && jobs.length < 3) return { kind: "nothing", problem };
  if (job?.title && problem !== "closed") return { kind: "prose", page: { ...job, sourceUrl: addressOf(asked, opened.url, job.sourceUrl) } };
  if (!jobs.length) return { kind: "nothing", problem };
  const moved = asked.pathname.replace(/\/+$/u, "") !== opened.url.pathname.replace(/\/+$/u, "");
  return { kind: "list", page: {
    title: "", company: "", location: "", rawText: "", required: [], preferred: [], sourceUrl: "",
    notice: moved ? LEADS_TO_LIST : IS_A_LIST, jobs: jobs.map(({ card: _card, ...link }) => link),
  } };
}

/** The address the user gave, unless the site led elsewhere. */
function addressOf(asked: URL, final: URL, named: string): string {
  return named === normalizeJdSourceUrl(final.toString()) ? linkOf(asked, final) : named;
}
