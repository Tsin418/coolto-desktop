/** Picks the open jobs of one company that are worth the model's time. No model is asked here. */
import type { JobSourceListing } from "../agent-task/browser-lead-types.js";
import type { CompanyBoards } from "../job-search/board-reader.js";
import type { BoardProvider } from "../job-search/boards/board-address.js";
import { matchJobs } from "../job-search/match.js";
import type { FoundJob } from "../job-search/types.js";

/** Large companies have thousands of open jobs; a task that scores them all never ends. */
export const MAX_LEADS_PER_READ = 20;

export type JobSourceBoards = Pick<CompanyBoards, "read" | "detail">;

export interface JobSourceRequest {
  provider: BoardProvider;
  sourceKey: string;
  company: string;
  keyword: string;
  city: string;
}

export interface JobSourceChoice {
  listings: JobSourceListing[];
  /** Every job that is still open; undefined when the system hands out only a part of them. */
  openIds: string[] | undefined;
  /** What was looked at and what was left out, for the model. */
  note: string;
}

export async function chooseJobListings(boards: JobSourceBoards, request: JobSourceRequest): Promise<JobSourceChoice> {
  const { provider, sourceKey, company, keyword, city } = request;
  const query = { keyword: keyword.trim(), city: city.trim() };
  const page = await boards.read(provider, sourceKey, query).catch((error: unknown) => {
    throw new Error(`${company}：${error instanceof Error ? error.message : "招聘页暂时读不了，请稍后再试"}`, { cause: error });
  });
  const open = Math.max(page.total ?? 0, page.jobs.length);
  const asked = [query.keyword, query.city].filter(Boolean).join(" · ");
  if (!query.keyword && open > MAX_LEADS_PER_READ) {
    throw new Error(`${company} 在招 ${open} 个岗位，太多了。请从用户的目标或简历里取一个岗位名，带上 keyword 再读`);
  }
  const matched = asked ? matchJobs(page.jobs, query).map(({ job }) => job) : page.jobs;
  const chosen = await Promise.all(matched.slice(0, MAX_LEADS_PER_READ).map((job) =>
    // A job without its text can still be opened on its own page.
    job.complete ? job : boards.detail(job, provider, sourceKey, query).catch(() => job)));
  return {
    listings: chosen.map((job) => listing(job, company)),
    openIds: page.partial ? undefined : page.jobs.map(externalId),
    note: asked
      ? `${company} 在招 ${open} 个，本机按「${asked}」筛出 ${matched.length} 个，只写入最相关的 ${chosen.length} 个。` +
        "要看别的方向，换一个 keyword 再读；不得把没写入的岗位说成已看过。"
      : `${company} 在招 ${open} 个，已全部写入。`,
  };
}

function listing(job: FoundJob, company: string): JobSourceListing {
  return {
    externalId: externalId(job), company, role: job.title, location: job.location,
    workplaceType: job.remote ? "remote" : null, description: job.text,
    targetUrl: job.url, sourceUpdatedAt: job.updatedAt,
  };
}

function externalId(job: FoundJob): string {
  return job.id.slice(job.source.length + 1);
}
