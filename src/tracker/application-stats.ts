import type { ApplicationStatusEvent, InterviewRound } from "./child-types.js";
import type { ApplicationDeliveryMethod } from "./delivery-method.js";
import { standingStatusEvents } from "./status-history.js";
import type { ApplicationRecord, ApplicationStatus } from "./types.js";

/** A share of fewer applications than this says nothing; only the numbers are given. */
export const MIN_FOR_RATE = 5;

export interface ApplicationOutcome {
  total: number;
  /** The employer answered in any way, a refusal included. */
  replied: number;
  interviewed: number;
  offers: number;
  rejected: number;
}

export interface ApplicationGroup extends ApplicationOutcome {
  key: string;
  /** A website, or how the application reached the employer. */
  site?: string;
  method?: ApplicationDeliveryMethod;
  /** Null: no resume was sent. */
  resume?: string | null;
}

export interface ApplicationStats extends ApplicationOutcome {
  thisWeek: number;
  /** Applications an employer moved or arranged an interview for this week, whenever they were sent. */
  heardThisWeek: number;
  channels: ApplicationGroup[];
  resumes: ApplicationGroup[];
}

interface Counted { application: ApplicationRecord; outcome: Omit<ApplicationOutcome, "total"> }

/** What came of the applications so far, from the records on this computer alone. */
export function applicationStats(
  applications: readonly ApplicationRecord[],
  events: readonly ApplicationStatusEvent[],
  interviews: readonly InterviewRound[],
  now = Date.now(),
): ApplicationStats {
  const history = grouped(events, (event) => event.applicationId);
  const rounds = interviews.filter((item) => item.status !== "canceled");
  const answered = new Set(rounds.map((item) => item.applicationId));
  // Many employers send the same test to everybody who applies.
  const met = new Set(rounds.filter((item) => item.interviewType !== "assessment")
    .map((item) => item.applicationId));
  const counted = applications.map((application): Counted => {
    const reached = reachedStatuses(application, history.get(application.id) ?? []);
    const offers = Number(reached.has("offer"));
    const interviewed = Number(offers || reached.has("interviewing") || met.has(application.id));
    const rejected = Number(reached.has("rejected"));
    return { application, outcome: {
      offers, interviewed, rejected,
      replied: Number(interviewed || rejected || reached.has("screening") || answered.has(application.id)),
    } };
  });
  const [from, to] = weekOf(now);
  const inWeek = (at: string) => Date.parse(at) >= from && Date.parse(at) < to;
  const heard = new Set([
    ...applications.flatMap((item) => standingStatusEvents(history.get(item.id) ?? []).filter((event) => !ofUnknownDay(event, item)))
      .filter((event) => event.toStatus !== "applied" && event.toStatus !== "no_response" && inWeek(event.occurredAt)),
    // One that was over before this week was arranged before it, whenever it was written down.
    ...rounds.filter((item) => inWeek(item.createdAt) && !(item.scheduledAt && Date.parse(item.scheduledAt) < from)),
  ].map((item) => item.applicationId));
  return {
    ...sum(counted),
    heardThisWeek: applications.filter((item) => heard.has(item.id)).length,
    // One whose date nobody knows belongs to no week; the day it was noted down says nothing about it.
    thisWeek: applications.filter((item) => item.appliedAt !== null && inWeek(item.appliedAt)).length,
    channels: groups(counted, channelOf),
    resumes: groups(counted, resumeOf),
  };
}

/** Read from a table without a date, together with the application: it bears the time of the import. */
function ofUnknownDay(event: ApplicationStatusEvent, { appliedAt, createdAt }: ApplicationRecord): boolean {
  return appliedAt === null && !event.reason && event.occurredAt === createdAt;
}

export function rate(part: number, total: number): number | null {
  return total >= MIN_FOR_RATE ? Math.round(part / total * 100) : null;
}

/**
 * Every status the application really was in. One that is over or went silent after an interview
 * still had it, and a correction takes back the status that was set by mistake.
 */
export function reachedStatuses(
  application: ApplicationRecord, events: readonly ApplicationStatusEvent[],
): Set<ApplicationStatus> {
  return new Set(["applied", ...standingStatusEvents(events).map((event) => event.toStatus), application.status]);
}

function groups(
  counted: readonly Counted[],
  identify: (application: ApplicationRecord) => Omit<ApplicationGroup, keyof ApplicationOutcome>,
): ApplicationGroup[] {
  return [...grouped(counted, ({ application }) => identify(application).key).values()]
    // The newest application says what the resume is called today.
    .map((items) => ({ ...identify(newest(items)), ...sum(items) }))
    .sort((left, right) => right.total - left.total || left.key.localeCompare(right.key));
}

function newest(items: readonly Counted[]): ApplicationRecord {
  return items.map(({ application }) => application)
    .reduce((left, right) => right.createdAt > left.createdAt ? right : left);
}

function sum(items: readonly Counted[]): ApplicationOutcome {
  const count = (key: keyof Counted["outcome"]) =>
    items.reduce((total, { outcome }) => total + outcome[key], 0);
  return {
    total: items.length, replied: count("replied"), interviewed: count("interviewed"),
    offers: count("offers"), rejected: count("rejected"),
  };
}

/** A person who passes the resume on is the channel, wherever the job itself is published. */
const BY_PERSON = new Set<ApplicationDeliveryMethod>(["email_fill", "referral", "headhunter", "offline"]);

function channelOf(application: ApplicationRecord) {
  const { deliveryMethod: method, targetUrl } = application;
  if (targetUrl && !BY_PERSON.has(method)) {
    try {
      const site = new URL(targetUrl).hostname.toLowerCase().replace(/^www\./u, "");
      if (site) return { key: `site:${site}`, site };
    } catch { /* counted by its method */ }
  }
  return { key: `method:${method}`, method };
}

function resumeOf(application: ApplicationRecord) {
  const { resumeId, resumeFileId, resumeTitleSnapshot: title } = application;
  const id = resumeId ?? resumeFileId;
  return id || title ? { key: `resume:${id ?? title}`, resume: title ?? "" } : { key: "none", resume: null };
}

function grouped<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = result.get(key);
    if (group) group.push(item); else result.set(key, [item]);
  }
  return result;
}

/** The week starts on the user's own Monday (this computer's zone), not the UTC one. */
export function weekOf(now: number): [from: number, to: number] {
  const date = new Date(now);
  const monday = date.getDate() - (date.getDay() + 6) % 7;
  return [0, 7].map((days) =>
    new Date(date.getFullYear(), date.getMonth(), monday + days).getTime()) as [number, number];
}
