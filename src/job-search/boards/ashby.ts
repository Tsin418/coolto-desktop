import { foundJob, foundJobs } from "../found-job.js";
import { list, object, rows, sections, string } from "../job-text.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

export const ashbyBoard: JobBoard = {
  provider: "ashby", name: "Ashby",
  hosts: () => ["api.ashbyhq.com"],
  pageUrl: (key) => `https://jobs.ashbyhq.com/${encodeURIComponent(key)}`,
  read: async (key, _query, read) => {
    const data = object(await read.json(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(key)}?includeCompensation=true`));
    const company = nameFromKey(key);
    const { jobs } = foundJobs(rows(data.jobs).filter((job) => job.isListed !== false).map((job) => {
      const others = Array.isArray(job.secondaryLocations) ? job.secondaryLocations.map((place) => object(place).location) : [];
      return foundJob(boardSource("ashby", key), "Ashby", {
        externalId: job.id, title: job.title, company, url: job.jobUrl,
        location: list([job.location, ...others]).slice(0, 5).join("; "), remote: job.workplaceType === "Remote",
        pay: string(object(job.compensation).compensationTierSummary) || null,
        updatedAt: job.publishedAt, text: sections([["", job.descriptionHtml ?? job.descriptionPlain]]),
      });
    }), undefined);
    return { company: null, jobs, total: jobs.length, partial: false };
  },
};
