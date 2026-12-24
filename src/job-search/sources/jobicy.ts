import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { englishKeyword } from "../keywords.js";
import { list, object, payRange, rows, sections } from "../job-text.js";
import type { JobSearchSource } from "../types.js";

const NAME = "Jobicy";

/** Remote jobs of the last seven days. Its terms: name the source and link to the address it gives. */
export const jobicySource: JobSearchSource = {
  id: "jobicy", words: "en", name: NAME, home: "https://jobicy.com/",
  hosts: ["jobicy.com"], kinds: ["remote"],
  skip: ({ keyword }) => englishKeyword(keyword) ? undefined : "这里要用英文关键词搜索",
  search: async ({ keyword, city }, read) => {
    const region = regionOf(city);
    const parameters = new URLSearchParams({ count: "50", tag: englishKeyword(keyword)! });
    if (region !== "overseas") parameters.set("geo", region === "hongkong" ? "hong-kong" : "china");
    const data = object(await read.json(`https://jobicy.com/api/jobs?${parameters}`));
    return foundJobs(rows(data.jobs).map((job) => foundJob("jobicy", NAME, {
      externalId: job.id, title: job.jobTitle, company: job.companyName, remote: true,
      location: list(String(job.jobGeo ?? "").split(",")).join(", "), url: job.url,
      updatedAt: job.pubDate, closesAt: job.expiryDate,
      pay: payRange(job.salaryMin, job.salaryMax, job.salaryCurrency, job.salaryPeriod),
      text: sections([["", job.jobDescription]]),
    })), data.jobCount);
  },
};
