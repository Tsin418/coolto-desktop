import { englishPlace, onlyCity } from "../cities.js";
import { foundJob } from "../found-job.js";
import { englishKeyword } from "../keywords.js";
import { list, object, rows, sections, string } from "../job-text.js";
import type { FoundJob } from "../types.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

const PAGE = 20;
const MAX_PAGES = 5;

/** Its list answers a search only, twenty at a time. A key is "tenant/wd5/site". */
export const workdayBoard: JobBoard = {
  provider: "workday", name: "Workday",
  hosts: (key) => [hostOf(key)],
  pageUrl: (key) => `https://${hostOf(key)}/${encodeURIComponent(siteOf(key))}`,
  read: async (key, { keyword, city }, read) => {
    const searchText = [englishKeyword(keyword) ?? keyword, onlyCity(city) ? englishPlace(city) : ""].filter(Boolean).join(" ");
    const company = nameFromKey(key.split("/")[0]!);
    const jobs: FoundJob[] = [];
    let total = 0;
    let seen = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = object(await read.json(`${apiOf(key)}/jobs`, { body: { appliedFacets: {}, limit: PAGE, offset: page * PAGE, searchText } }));
      const postings = rows(data.jobPostings);
      // Later pages of some sites say 0.
      total = Math.max(total, Number(data.total) || 0);
      seen += postings.length;
      for (const posting of postings) {
        const path = string(posting.externalPath);
        const found = path.startsWith("/") ? foundJob(boardSource("workday", key), "Workday", {
          externalId: path, title: posting.title, company, location: posting.locationsText,
          url: `https://${hostOf(key)}/${encodeURIComponent(siteOf(key))}${path}`,
          updatedAt: postedOn(string(posting.postedOn)), complete: false, text: "",
        }) : undefined;
        if (found) jobs.push(found);
      }
      if (postings.length < PAGE || seen >= total) break;
    }
    return { company: null, jobs, total, partial: Boolean(searchText) || seen < total };
  },
  detail: async (job, key, read) => {
    const path = job.id.slice(job.source.length + 1);
    const info = object(object(await read.json(`${apiOf(key)}${path}`)).jobPostingInfo);
    const places = list([info.location, ...(Array.isArray(info.additionalLocations) ? info.additionalLocations : [])]);
    return { ...job, complete: true, location: places.slice(0, 5).join("; ") || job.location, text: sections([["", info.jobDescription]]) };
  },
};

function hostOf(key: string): string {
  const [tenant, shard] = key.split("/");
  return `${tenant}.${shard}.myworkdayjobs.com`;
}

function siteOf(key: string): string { return key.split("/")[2] ?? ""; }

function apiOf(key: string): string {
  return `https://${hostOf(key)}/wday/cxs/${encodeURIComponent(key.split("/")[0]!)}/${encodeURIComponent(siteOf(key))}`;
}

/** "Posted 5 Days Ago"; "30+" is no date. */
function postedOn(text: string): number | undefined {
  const days = /today|今天/iu.test(text) ? 0 : /yesterday|昨天/iu.test(text) ? 1 : Number(/(\d+)(?!\d|\+)\s*(?:days?|天)/iu.exec(text)?.[1] ?? NaN);
  return Number.isFinite(days) ? Date.now() - days * 86_400_000 : undefined;
}
