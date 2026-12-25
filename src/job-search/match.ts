/** Local filter and order of published jobs. No model is asked. */
import { placeMatch, wantsRemote } from "./cities.js";
import { keywordScore } from "./keywords.js";
import type { FoundJob, JobKind } from "./types.js";

export interface JobFilter {
  keyword: string;
  city: string;
  /** Left out for the jobs of one company, where every kind counts. */
  kind?: JobKind;
}

export interface MatchedJob {
  job: FoundJob;
  /** 0–100, see `keywordScore`. */
  score: number;
  /** The place is only a wider one ("广东", "全国") or not stated. */
  unsureOfPlace: boolean;
  /** Names of other sources that list the same job. */
  alsoOn: string[];
}

const FIRST_JOB = /实习|校招|校园招聘|应届|管培|培训生|\bintern(?:s|ship)?\b|\b(?:new|recent|fresh)\s+grad|\bgraduate\s+(?:program|trainee)|\btrainee\b/iu;

export function matchJobs(jobs: readonly FoundJob[], filter: JobFilter, now = Date.now()): MatchedJob[] {
  return merged(jobs.flatMap((job) => match(job, filter, now) ?? [])).sort(compare);
}

function match(job: FoundJob, { keyword, city, kind }: JobFilter, now: number): MatchedJob | undefined {
  if (job.closesAt && Date.parse(job.closesAt) < now) return undefined;
  if (kind === "remote" && !job.remote) return undefined;
  // A campus careers page holds campus jobs only, and their titles seldom say so.
  const firstJob = FIRST_JOB.test(job.title) || job.source.startsWith("moka/campus/");
  // "实习" typed as the keyword is a wish for exactly those.
  if (kind === "social" && firstJob && !FIRST_JOB.test(keyword)) return undefined;
  if (kind === "campus" && !firstJob && !["ncss", "baidu"].includes(job.source)) return undefined;
  // A remote job names who may take it, not where the desk is; its source was asked for the region.
  const place = kind === "remote" || (job.remote && wantsRemote(city)) ? "city" : placeMatch(job.location, city);
  if (place === "none") return undefined;
  const score = keywordScore(keyword, job.title, job.text);
  return score > 0 ? { job, score, unsureOfPlace: place === "wide", alsoOn: [] } : undefined;
}

/** The same job on two sites is one result: the more complete one, which names the other site. */
function merged(matches: MatchedJob[]): MatchedJob[] {
  const kept: MatchedJob[] = [];
  const byKey = new Map<string, MatchedJob>();
  for (const candidate of [...matches].sort((left, right) => Number(right.job.complete) - Number(left.job.complete))) {
    const name = sameJob(candidate.job);
    const named = byKey.get(name);
    // One company can have two openings with the same title in one city; its own list keeps them apart.
    const known = byKey.get(candidate.job.url) ?? (named?.job.source === candidate.job.source ? undefined : named);
    if (known) {
      const { sourceName } = candidate.job;
      if (sourceName !== known.job.sourceName && !known.alsoOn.includes(sourceName)) known.alsoOn.push(sourceName);
      continue;
    }
    kept.push(candidate);
    byKey.set(candidate.job.url, candidate);
    if (!named) byKey.set(name, candidate);
  }
  return kept;
}

function sameJob({ company, title, location }: FoundJob): string {
  return [company, title, location].map((part) => part.toLowerCase().replace(/[\s（）()【】[\]·,，-]/gu, "")).join("|");
}

/** Good matches first; among equals the certain place and then the latest. */
function compare(left: MatchedJob, right: MatchedJob): number {
  return scoreLevel(right.score) - scoreLevel(left.score) || Number(left.unsureOfPlace) - Number(right.unsureOfPlace) ||
    (right.job.updatedAt ?? "").localeCompare(left.job.updatedAt ?? "") || left.job.id.localeCompare(right.job.id);
}

/** How well a keyword was met: 3 names it, 0 says nothing of it. */
export function scoreLevel(score: number): number {
  return score >= 90 ? 3 : score >= 55 ? 2 : score >= 40 ? 1 : 0;
}
