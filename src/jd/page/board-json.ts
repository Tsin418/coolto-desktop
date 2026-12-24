/** The jobs in the public answers of recruiting systems. Everything in them is written by others. */
import { decodeHtmlEntities } from "../../net/html-entities.js";
import { readHtmlPage } from "../../net/html-page.js";
import { usableJdSourceUrl } from "../source.js";

export interface BoardJob {
  title: string;
  /** Empty when the answer does not name the company. */
  company: string;
  location: string;
  /** The page of the job. */
  url: string;
  ids: string[];
  /** Read only when it is needed, as a board may hold hundreds. Headings start with "## ". */
  description: () => string;
}

type Json = Record<string, unknown>;
const MAX_JOBS = 1_000;

/** One job for the answer about one job, all of them for the answer about a board. */
export function boardJobs(body: string): BoardJob[] {
  let value: unknown;
  try { value = JSON.parse(body); } catch { return []; }
  const { name: account, hiringOrganization, Data: tencent, jobPostingInfo: workday } = object(value);
  if (tencent) return [tencentJob(object(tencent))].flat();
  if (workday) return [workdayJob(object(workday), text(object(hiringOrganization).name))].flat();
  const { jobs, content } = object(value);
  const list = [value, jobs, content].find(Array.isArray) ?? [value];
  return list.slice(0, MAX_JOBS).flatMap((item: unknown) => jobOf(object(item), text(account)));
}

function jobOf(job: Json, account: string): BoardJob | [] {
  if (job.isListed === false) return [];
  if ("absolute_url" in job) {
    return named(job, job.title, job.company_name, text(object(job.location).name), job.absolute_url, () => lines(decodeHtmlEntities(text(job.content))));
  }
  if ("hostedUrl" in job) return named(job, job.text, "", text(object(job.categories).location), job.hostedUrl, () => leverText(job));
  if ("jobUrl" in job) {
    const places = [job.location, ...array(job.secondaryLocations).map((place) => object(place).location)].map(text);
    const pay = text(object(job.compensation).compensationTierSummary);
    return named(job, job.title, "", places.filter(Boolean).join("; "), job.jobUrl,
      () => [pay, lines(text(job.descriptionHtml)) || text(job.descriptionPlain)].filter(Boolean).join("\n"));
  }
  if ("shortcode" in job) {
    const place = [job.city, job.country].map(text).filter(Boolean).join(", ");
    return named(job, job.title, account, job.telecommuting === true ? ["Remote", place].filter(Boolean).join(", ") : place, job.url, () => lines(text(job.description)));
  }
  if ("uuid" in job && "workLocations" in job) {
    const { role, company } = object(job.description);
    return named({ id: job.uuid }, job.name, job.companyName, array(job.workLocations).map(text).filter(Boolean).join("; "), job.url,
      () => [lines(text(role)), lines(text(company))].filter(Boolean).join("\n\n"));
  }
  if ("name" in job && ("jobAd" in job || "releasedDate" in job)) {
    const company = object(job.company);
    return named(job, job.name, company.name, text(object(job.location).fullLocation) || text(object(job.location).city),
      job.postingUrl ?? `https://jobs.smartrecruiters.com/${text(company.identifier)}/${text(job.id)}`, () => sections(object(object(job.jobAd).sections)));
  }
  return [];
}

function named(job: Json, title: unknown, company: unknown, location: string, url: unknown, description: () => string): BoardJob | [] {
  const address = usableJdSourceUrl(text(url));
  if (!text(title) || !address) return [];
  return { title: text(title), company: text(company), location, url: address, ids: [text(job.id), text(job.shortcode)].filter(Boolean), description };
}

/** Lever keeps what it asks for in `lists`, apart from the opening and the closing words. */
function leverText(job: Json): string {
  const part = (html: unknown, plain: unknown) => lines(text(html)) || text(plain);
  return [part(job.description, job.descriptionPlain),
    ...array(job.lists).map((item) => heading(object(item).text, lines(text(object(item).content)))),
    part(job.salaryDescription, job.salaryDescriptionPlain), part(job.additional, job.additionalPlain)].filter(Boolean).join("\n\n");
}

/** What the company says about itself comes last, so that the job stands at the top. */
function sections(parts: Json): string {
  return ["jobDescription", "qualifications", "additionalInformation", "companyDescription"].map((key) => {
    const part = object(parts[key]);
    return heading(part.title, lines(text(part.text)));
  }).filter(Boolean).join("\n\n");
}

function workdayJob(job: Json, company: string): BoardJob | [] {
  const places = [job.location, ...array(job.additionalLocations)].map(text).filter(Boolean).join("; ");
  return named(job, job.title, company, places, job.externalUrl, () => lines(text(job.jobDescription)));
}

function tencentJob(job: Json): BoardJob | [] {
  const url = text(job.PostURL).replace(/^http:/u, "https:");
  return named({ id: job.PostId }, job.RecruitPostName, "腾讯", text(job.LocationName), url,
    () => [heading("岗位职责", text(job.Responsibility)), heading("岗位要求", text(job.Requirement))].filter(Boolean).join("\n\n"));
}

function heading(title: unknown, body: string): string {
  return body && text(title) ? `## ${text(title)}\n${body}` : body;
}
function lines(html: string): string {
  if (!html) return "";
  const page = readHtmlPage(html, 100_000);
  return page.text || page.chrome;
}
function object(value: unknown): Json { return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {}; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n?/gu, "\n").trim() : typeof value === "number" ? String(value) : "";
}
