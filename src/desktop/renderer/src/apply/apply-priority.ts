/** Which saved job to apply for first: the last day, then how well it suits the user, then when it was saved. */
import { placeMatch } from "../../../../job-search/cities.js";
import { keywordScore } from "../../../../job-search/keywords.js";
import { scoreLevel } from "../../../../job-search/match.js";
import { jobSearchDefaults } from "../../../../profile/job-search-defaults.js";
import type { UserProfile } from "../../../../api/types.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { shortDate } from "../lib/short-date.js";
import { daysLeft } from "./apply-ways.js";

export interface JobDirection { keywords: string[]; cities: string[] }
export const NO_DIRECTION: JobDirection = { keywords: [], cities: [] };

export interface PriorityJob {
  id: string;
  title: string;
  targetRole?: string | null;
  location?: string | null;
  rawText?: string;
  createdAt: string;
  delivery?: { deadline: string | null } | undefined;
}

export interface RankedJob {
  id: string;
  /** One short sentence about why it stands where it does. */
  reason: string;
}

/** The roles and cities the user wants. The title of the current job is not a wish, so it is left out. */
export function jobDirection(profile: Partial<UserProfile>): JobDirection {
  const { keywords, cities } = jobSearchDefaults({
    careerTargets: profile.careerTargets ?? [], targetRoles: profile.targetRoles ?? [],
    targetLocations: profile.targetLocations ?? [], currentTitle: null,
    jobTypes: [], workMode: profile.workMode ?? "flexible",
  });
  return { keywords, cities };
}

interface Fit { role: number; city: number }

function fitOf(job: PriorityJob, { keywords, cities }: JobDirection): Fit {
  const name = `${job.title} ${job.targetRole ?? ""}`;
  const role = Math.max(0, ...keywords.map((word) => scoreLevel(keywordScore(word, name, job.rawText ?? ""))));
  const place = cities.length ? placeMatch(job.location ?? "", cities.join("、")) : "none";
  return { role, city: place === "city" && job.location?.trim() ? 2 : place === "wide" ? 1 : 0 };
}

function reasonOf(days: number | undefined, { role, city }: Fit, createdAt: string): string {
  if (days !== undefined && days < 0) return translate("已过截止日期");
  if (days === 0) return translate("今天截止");
  if (days === 1) return translate("明天截止");
  if (days !== undefined) return translateFormat("{count} 天后截止", { count: days });
  if (role === 3) return translate(city === 2 ? "和目标岗位一致，城市也对" : "和目标岗位一致");
  if (role > 0) return translate(city === 2 ? "和目标岗位相近，城市也对" : "和目标岗位相近");
  if (city === 2) return translate("在目标城市");
  return translateFormat("{date} 存下", { date: shortDate(createdAt) });
}

/** The jobs in the order to apply for them: a last day ahead first, one that is over last. */
export function rankJobs(jobs: readonly PriorityJob[], direction: JobDirection, now = new Date()): RankedJob[] {
  return jobs.map((job) => {
    const days = job.delivery?.deadline ? daysLeft(job.delivery.deadline, now) : undefined;
    const fit = fitOf(job, direction);
    const group = days === undefined ? 1 : days < 0 ? 2 : 0;
    return { job, days, fit, group };
  }).sort((left, right) => left.group - right.group
    || (left.group === 0 ? left.days! - right.days! : 0)
    || (right.fit.role * 2 + right.fit.city) - (left.fit.role * 2 + left.fit.city)
    || right.job.createdAt.localeCompare(left.job.createdAt))
    .map(({ job, days, fit }) => ({ id: job.id, reason: reasonOf(days, fit, job.createdAt) }));
}
