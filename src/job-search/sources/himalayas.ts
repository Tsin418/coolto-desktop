import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { englishKeyword } from "../keywords.js";
import { list, object, payRange, rows, sections } from "../job-text.js";
import type { JobSearchQuery, JobSearchSource } from "../types.js";

const NAME = "Himalayas";

/** Remote jobs. Its terms: name the source, and send applicants to the address it gives. */
export const himalayasSource: JobSearchSource = {
  id: "himalayas", words: "en", name: NAME, home: "https://himalayas.app/jobs",
  hosts: ["himalayas.app"], kinds: ["remote"],
  skip: ({ keyword }) => englishKeyword(keyword) ? undefined : "这里要用英文关键词搜索",
  search: async (query, read) => {
    const parameters = new URLSearchParams({ q: englishKeyword(query.keyword)!, page: "1", ai_training: "hide", ...country(query) });
    const data = object(await read.json(`https://himalayas.app/jobs/api/search?${parameters}`));
    return foundJobs(rows(data.jobs).map((job) => {
      const places = list(job.locationRestrictions);
      return foundJob("himalayas", NAME, {
        externalId: idOf(job.guid), title: job.title, company: job.companyName, remote: true,
        location: places.length > 4 ? `${places.slice(0, 4).join(", ")} +${places.length - 4}` : places.join(", ") || "Worldwide",
        url: job.applicationLink ?? job.guid, updatedAt: job.pubDate, closesAt: job.expiryDate,
        pay: payRange(job.minSalary, job.maxSalary, job.currency, job.salaryPeriod), text: sections([["", job.description]]),
      });
    }), data.totalCount);
  },
};

function country({ city }: JobSearchQuery): { country?: string } {
  const region = regionOf(city);
  return region === "hongkong" ? { country: "HK" } : region === "overseas" ? {} : { country: "CN" };
}

function idOf(guid: unknown): string {
  return String(guid ?? "").replace(/^https:\/\/himalayas\.app\/companies\//u, "").slice(0, 200);
}
