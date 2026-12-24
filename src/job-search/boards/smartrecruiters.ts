import { regionOf } from "../cities.js";
import { foundJob } from "../found-job.js";
import { englishKeyword } from "../keywords.js";
import { list, object, rows, sections, string } from "../job-text.js";
import type { FoundJob } from "../types.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

const PAGE = 100;
const MAX_PAGES = 3;

/** Its boards can hold thousands of jobs, so it is asked for the region and the words of the user. */
export const smartRecruitersBoard: JobBoard = {
  provider: "smartrecruiters", name: "SmartRecruiters",
  hosts: () => ["api.smartrecruiters.com"],
  pageUrl: (key) => `https://careers.smartrecruiters.com/${encodeURIComponent(key)}`,
  read: async (key, { keyword, city }, read) => {
    const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(key)}/postings`;
    const region = regionOf(city);
    const query = new URLSearchParams({ limit: String(PAGE) });
    const words = englishKeyword(keyword) ?? keyword;
    if (words) query.set("q", words);
    if (region === "mainland" || region === "hongkong") query.set("country", region === "mainland" ? "cn" : "hk");
    const jobs: FoundJob[] = [];
    let company: string | null = null;
    let total = 0;
    let seen = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = object(await read.json(`${base}?${query}&offset=${page * PAGE}`));
      const content = rows(data.content);
      total = Number(data.totalFound) || content.length;
      seen += content.length;
      for (const job of content) {
        company ??= string(object(job.company).name) || null;
        const place = object(job.location);
        const found = foundJob(boardSource("smartrecruiters", key), "SmartRecruiters", {
          externalId: job.id, title: job.name, company: company ?? nameFromKey(key), remote: place.remote === true,
          location: string(place.fullLocation) || list([place.city, place.region, place.country]).join(", "),
          url: `https://jobs.smartrecruiters.com/${encodeURIComponent(key)}/${encodeURIComponent(string(job.id))}`,
          updatedAt: job.releasedDate, complete: false, text: "",
        });
        if (found) jobs.push(found);
      }
      if (seen >= total || !content.length) break;
    }
    // The site answers for an unknown company as it does for one without jobs.
    return { company, jobs, total, partial: Boolean(words) || query.has("country") || seen < total };
  },
  detail: async (job, key, read) => {
    const id = job.id.slice(job.source.length + 1);
    const data = object(await read.json(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(key)}/postings/${encodeURIComponent(id)}`));
    const parts = object(object(data.jobAd).sections);
    return { ...job, complete: true, text: sections(
      ["jobDescription", "qualifications", "additionalInformation", "companyDescription"].map((name) => {
        const part = object(parts[name]);
        return [string(part.title), part.text] as const;
      })) };
  },
};
