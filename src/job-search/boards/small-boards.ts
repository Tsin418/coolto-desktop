/** Systems of smaller companies, whose boards come whole in one answer. */
import { foundJob, foundJobs } from "../found-job.js";
import { list, object, rows, sections, string } from "../job-text.js";
import { boardSource, nameFromKey, type JobBoard } from "./types.js";

export const workableBoard: JobBoard = {
  provider: "workable", name: "Workable",
  hosts: () => ["apply.workable.com"],
  pageUrl: (key) => `https://apply.workable.com/${encodeURIComponent(key)}/`,
  read: async (key, _query, read) => {
    const data = object(await read.json(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(key)}?details=true`));
    const company = string(data.name) || null;
    const { jobs } = foundJobs(rows(data.jobs).map((job) => foundJob(boardSource("workable", key), "Workable", {
      externalId: job.shortcode, title: job.title, company: company ?? nameFromKey(key), url: job.url, remote: job.telecommuting === true,
      location: [...new Set(list([job.city, job.state, job.country]))].join(", "),
      updatedAt: job.published_on ?? job.created_at, text: sections([["", job.description]]),
    })), undefined);
    return { company, jobs, total: jobs.length, partial: false };
  },
};

export const recruiteeBoard: JobBoard = {
  provider: "recruitee", name: "Recruitee",
  hosts: (key) => [`${key}.recruitee.com`],
  pageUrl: (key) => `https://${key}.recruitee.com/`,
  read: async (key, _query, read) => {
    const offers = rows(object(await read.json(`https://${key}.recruitee.com/api/offers/`)).offers);
    const company = string(offers[0]?.company_name) || null;
    const { jobs } = foundJobs(offers.map((job) => foundJob(boardSource("recruitee", key), "Recruitee", {
      externalId: job.id ?? job.slug, title: job.title ?? firstTitle(job.translations), company: company ?? nameFromKey(key),
      location: job.location, url: job.careers_url, remote: job.remote === true,
      updatedAt: zoned(job.published_at), closesAt: zoned(job.close_at), text: sections([["", job.description], ["", job.requirements]]),
    })), undefined);
    return { company, jobs, total: jobs.length, partial: false };
  },
};

export const teamtailorBoard: JobBoard = {
  provider: "teamtailor", name: "Teamtailor",
  hosts: (key) => [key],
  pageUrl: (key) => `https://${key}/jobs`,
  read: async (key, _query, read) => {
    const feed = object(await read.json(`https://${key}/jobs.json`));
    const company = string(feed.title) || null;
    const { jobs } = foundJobs(rows(feed.items).map((item) => {
      const posting = object(item._jobposting);
      const places = Array.isArray(posting.jobLocation) ? posting.jobLocation.map((place) => object(object(place).address)) : [];
      return foundJob(boardSource("teamtailor", key), "Teamtailor", {
        externalId: item.id, title: item.title, company: company ?? nameFromKey(key.split(".")[0]!), url: item.url,
        location: places.map((place) => list([place.addressLocality, place.addressCountry]).join(", ")).filter(Boolean).slice(0, 5).join("; "),
        updatedAt: item.date_published, closesAt: posting.validThrough, text: sections([["", item.content_html]]),
      });
    }), undefined);
    return { company, jobs, total: jobs.length, partial: typeof feed.next_url === "string" };
  },
};

/** "2026-12-17 08:41:16 UTC" */
function zoned(value: unknown): string {
  return string(value).replace(/^(\S+) (\S+) UTC$/u, "$1T$2Z");
}

function firstTitle(translations: unknown): unknown {
  return Object.values(object(translations)).map((translation) => object(translation).title).find(Boolean);
}
