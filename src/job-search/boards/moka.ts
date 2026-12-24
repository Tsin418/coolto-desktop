import { foundJob } from "../found-job.js";
import { chineseKeyword } from "../keywords.js";
import { list, object, rows, sections, string } from "../job-text.js";
import type { FoundJob } from "../types.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

const PAGE = 30;
const MAX_PAGES = 5;

/**
 * Companies decide in Moka who may read their list, and many allow only their own servers. Then the
 * answer is 403 and the user opens the page instead. A key is "social/company/site".
 */
export const mokaBoard: JobBoard = {
  provider: "moka", name: "Moka",
  hosts: () => ["api.mokahr.com"],
  pageUrl: (key) => {
    const [mode, company, site] = key.split("/").map(encodeURIComponent);
    return `https://app.mokahr.com/${mode}-recruitment/${company}/${site}`;
  },
  read: async (key, { keyword }, read) => {
    const [mode, company] = key.split("/") as [string, string, string];
    const query = new URLSearchParams({ mode, limit: String(PAGE) });
    // An empty keyword is refused.
    if (keyword) query.set("keyword", chineseKeyword(keyword));
    const jobs: FoundJob[] = [];
    let total = 0;
    let seen = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = object(await read.json(
        `https://api.mokahr.com/api-platform/v1/jobs/${encodeURIComponent(company)}?${query}&offset=${page * PAGE}`));
      const rowsHere = rows(data.jobs);
      total = Number(data.total) || rowsHere.length;
      seen += rowsHere.length;
      for (const job of rowsHere) {
        const places = Array.isArray(job.locations) ? job.locations.map(object) : [];
        const found = foundJob(boardSource("moka", key), "Moka", {
          externalId: job.id, title: job.title, company: nameFromKey(company), pay: monthPay(job),
          location: [...new Set(places.map((place) => list([place.province, place.city]).join(" ")))].filter(Boolean).slice(0, 5).join("、"),
          url: `${mokaBoard.pageUrl(key)}#/job/${encodeURIComponent(string(job.id))}`,
          updatedAt: job.updatedAt ?? job.publishedAt, text: sections([["", job.description]]),
        });
        if (found) jobs.push(found);
      }
      if (seen >= total || !rowsHere.length) break;
    }
    return { company: null, jobs, total, partial: Boolean(keyword) || seen < total };
  },
};

/** Thousands of yuan a month; other units are left to the posting itself. */
function monthPay({ minSalary, maxSalary, salaryUnit }: Record<string, unknown>): string | null {
  if (salaryUnit !== 0 && salaryUnit !== null) return null;
  const amounts = [minSalary, maxSalary].map(Number).filter((amount) => amount > 0);
  return amounts.length ? `${[...new Set(amounts)].join("–")}K/月` : null;
}
