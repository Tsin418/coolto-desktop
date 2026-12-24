/**
 * Search pages of job sites that Coolto does not read by itself: they want a sign-in or forbid it.
 * The user opens them in the built-in browser, and the address already holds the words and the city.
 */
import { englishPlace, onlyCity, placesIn, regionOf } from "./cities.js";
import { chineseKeyword, englishKeyword } from "./keywords.js";
import type { JobKind, JobSearchQuery, JobSiteLink } from "./types.js";

interface JobSite {
  id: string;
  name: string;
  kinds: readonly JobKind[];
  regions: ReadonlyArray<"mainland" | "hongkong" | "overseas">;
  link(query: JobSearchQuery): { url: string; cityFilled: boolean };
}

/**
 * Opened on 2026-12-24: BOSS, Zhaopin, 51job, Nowcoder, Shixiseng and LinkedIn showed the keyword or the
 * city that was asked for. JobsDB answered with its own address for the search. Liepin and Indeed
 * showed nothing to a check like that, so their addresses follow what their own pages link to.
 */
const JOB_SITES: readonly JobSite[] = [
  { id: "boss", name: "BOSS 直聘", kinds: ["social", "campus"], regions: ["mainland", "hongkong"], link: (query) => {
    const code = onlyCity(query.city)?.boss || (query.city.trim() ? 0 : 100010000);
    return address("https://www.zhipin.com/web/geek/jobs", { query: chinese(query), city: code || undefined }, Boolean(code));
  } },
  { id: "zhaopin", name: "智联招聘", kinds: ["social", "campus"], regions: ["mainland"], link: (query) => {
    const code = onlyCity(query.city)?.zhaopin;
    return address("https://www.zhaopin.com/jobs/", { jl: code || undefined, kw: chinese(query) }, Boolean(code));
  } },
  { id: "51job", name: "前程无忧", kinds: ["social", "campus"], regions: ["mainland"], link: (query) => {
    const code = onlyCity(query.city)?.job51;
    return address("https://we.51job.com/pc/search", { keyword: chinese(query), jobArea: code || undefined }, Boolean(code));
  } },
  { id: "liepin", name: "猎聘", kinds: ["social"], regions: ["mainland", "hongkong"], link: (query) =>
    address("https://www.liepin.com/zhaopin/", { key: chinese(query) }, false) },
  { id: "nowcoder", name: "牛客", kinds: ["campus"], regions: ["mainland"], link: (query) =>
    address("https://www.nowcoder.com/jobs/school/jobs", { search: chinese(query) }, false) },
  { id: "shixiseng", name: "实习僧", kinds: ["campus"], regions: ["mainland"], link: (query) => {
    const city = onlyCity(query.city);
    return address("https://www.shixiseng.com/interns", { keyword: chinese(query), city: city?.gb ? city.zh : undefined }, Boolean(city?.gb));
  } },
  { id: "linkedin", name: "LinkedIn", kinds: ["social", "campus", "remote"], regions: ["mainland", "hongkong", "overseas"], link: (query) => {
    const place = placesIn(query.city)[0];
    // f_WT=2 is its filter for remote jobs.
    return address("https://www.linkedin.com/jobs/search/", {
      keywords: english(query), location: place ? englishPlace(place) : undefined, f_WT: query.kind === "remote" ? 2 : undefined,
    }, Boolean(place));
  } },
  { id: "jobsdb", name: "JobsDB", kinds: ["social", "campus"], regions: ["hongkong"], link: (query) =>
    address("https://hk.jobsdb.com/jobs", { keywords: english(query) }, true) },
  { id: "indeed", name: "Indeed", kinds: ["social", "campus", "remote"], regions: ["hongkong", "overseas"], link: (query) => {
    const place = placesIn(query.city)[0];
    const host = regionOf(query.city) === "hongkong" ? "hk.indeed.com" : "www.indeed.com";
    return address(`https://${host}/jobs`, { q: english(query), l: place ? englishPlace(place) : undefined }, Boolean(place));
  } },
];

export function jobSiteLinks(query: JobSearchQuery): JobSiteLink[] {
  const region = regionOf(query.city);
  return JOB_SITES
    .filter(({ kinds, regions }) => kinds.includes(query.kind) && (region === "any" || regions.includes(region)))
    .map(({ id, name, link }) => ({ id, name, ...link(query) }));
}

function chinese({ keyword }: JobSearchQuery): string { return chineseKeyword(keyword); }
function english({ keyword }: JobSearchQuery): string { return englishKeyword(keyword) ?? keyword; }

function address(base: string, parameters: Record<string, string | number | undefined>, cityFilled: boolean) {
  const url = new URL(base);
  for (const [name, value] of Object.entries(parameters)) if (value !== undefined && value !== "") url.searchParams.set(name, String(value));
  return { url: url.toString(), cityFilled };
}
