import { englishPlace, onlyCity, placesIn, regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { englishKeyword } from "../keywords.js";
import { list, object, rows, sections } from "../job-text.js";
import type { JobSearchSource } from "../types.js";

const NAME = "Workable";

/** One search over the companies that hire with Workable: Hong Kong, foreign firms in China, abroad. */
export const workableSource: JobSearchSource = {
  id: "workable", words: "en", name: NAME, home: "https://jobs.workable.com/",
  hosts: ["jobs.workable.com"], kinds: ["social", "campus", "remote"],
  skip: ({ keyword }) => englishKeyword(keyword) ? undefined : "这里要用英文关键词搜索",
  moreUrl: (query) => `https://jobs.workable.com/search?${new URLSearchParams({ query: words(query.keyword, query.kind), location: place(query.city) })}`,
  search: async ({ keyword, city, kind }, read) => {
    const query = new URLSearchParams({ query: words(keyword, kind), location: place(city) });
    if (kind === "remote") query.set("workplace", "remote");
    const data = object(await read.json(`https://jobs.workable.com/api/v1/jobs?${query}`));
    return foundJobs(rows(data.jobs).map((job) => {
      const company = object(job.company);
      const places = list(job.locations).filter((name) => name !== "TELECOMMUTE").map(shortPlace);
      return foundJob("workable", NAME, {
        externalId: job.id, title: job.title, company: company.title, location: [...new Set(places)].slice(0, 4).join("; "),
        url: job.url, remote: job.workplace === "remote", updatedAt: job.updated ?? job.created,
        text: sections([["", job.description], ["Requirements", job.requirementsSection], ["Benefits", job.benefitsSection]]),
      });
    }), data.totalSize);
  },
};

function words(keyword: string, kind: string): string {
  const english = englishKeyword(keyword) ?? keyword;
  return kind === "campus" && !/\b(?:intern|graduate|trainee)\b/iu.test(english) ? `${english} intern` : english;
}

/** Without a city the answer would be the whole world. */
function place(city: string): string {
  if (onlyCity(city)) return englishPlace(city);
  return regionOf(city) === "overseas" ? englishPlace(placesIn(city)[0]!) : "China";
}

/** "Hong Kong, Hong Kong, Hong Kong" */
function shortPlace(name: string): string {
  return [...new Set(name.split(",").map((part) => part.trim()))].join(", ");
}
