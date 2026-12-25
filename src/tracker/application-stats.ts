import { channelOf } from "./application-channel.js";
import type { ApplicationStatusEvent, InterviewRound, Reminder } from "./child-types.js";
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
  /** A job site or company, or how the application reached the employer. */
  site?: string;
  method?: ApplicationDeliveryMethod;
  /** Null: no resume was sent. */
  resume?: string | null;
}

/** Where the applications got to, and at which step the refused ones stopped. */
export interface ApplicationFunnel {
  tested: number;
  refusedAfter: { resume: number; test: number; interview: number };
}

export interface ApplicationStats extends ApplicationOutcome {
  funnel: ApplicationFunnel;
  thisWeek: number;
  /** Applications an employer moved or arranged an interview for this week, whenever they were sent. */
  heardThisWeek: number;
  channels: ApplicationGroup[];
  resumes: ApplicationGroup[];
}

interface Counted { application: ApplicationRecord; outcome: Omit<ApplicationOutcome, "total">; tested: boolean }

const TEST_WORDS = /笔试|测评|机考|在线(?:考试|编程|测试)|\b(?:assessment|(?:coding|written|online) (?:test|challenge))\b/iu;
const SAME_GO = 60_000;
const TALK_WORDS = /面试|初试|复试|[一二三四终群]面|\binterview/iu;

/** What came of the applications so far, from the records on this computer alone. */
export function applicationStats(
  applications: readonly ApplicationRecord[],
  events: readonly ApplicationStatusEvent[],
  interviews: readonly InterviewRound[],
  now = Date.now(),
  /** "完成笔试", from a notice that gives a last day and no round, tells of a test as well. */
  reminders: readonly (Pick<Reminder, "applicationId" | "title" | "dueAt" | "link"> & Partial<Pick<Reminder, "status">>)[] = [],
): ApplicationStats {
  const history = grouped(events, (event) => event.applicationId);
  const rounds = interviews.filter((item) => item.status !== "canceled");
  // A page to pick an interview time on is an answer as well.
  const answered = new Set([...rounds, ...reminders.filter((item) => item.link && item.status !== "canceled")].map((item) => item.applicationId));
  // Many employers send the same test to everybody who applies.
  const met = new Set(rounds.filter((item) => item.interviewType !== "assessment")
    .map((item) => item.applicationId));
  const tests = grouped(rounds.filter((item) => item.interviewType === "assessment"), (round) => round.applicationId);
  const testDue = new Set(reminders.filter((item) => item.dueAt && TEST_WORDS.test(item.title)).map((item) => item.applicationId));
  const counted = applications.map((application): Counted => {
    const own = history.get(application.id) ?? [];
    const reached = reachedStatuses(application, own);
    const offers = Number(reached.has("offer"));
    const steps = standingStatusEvents(own);
    const sent = tests.get(application.id);
    // A test used to move an application on to 面试, in the same go; only a talk makes it one, or the user who
    // moves it there by hand later.
    const byHand = (step: ApplicationStatusEvent) => sent!.every((round) => !step.reason && Date.parse(step.createdAt) - Date.parse(round.createdAt) > SAME_GO);
    const onlyTest = sent ? !steps.some((step) => step.toStatus === "interviewing" && byHand(step))
      : steps.some((step) => step.toStatus === "interviewing" && TEST_WORDS.test(step.reason ?? "") && !TALK_WORDS.test(step.reason ?? ""));
    const interviewed = Number(offers || met.has(application.id) || reached.has("interviewing") && !onlyTest);
    const tested = Boolean(sent) || testDue.has(application.id) || steps.some((step) => TEST_WORDS.test(step.reason ?? ""));
    const rejected = Number(reached.has("rejected"));
    return { application, tested, outcome: {
      offers, interviewed, rejected,
      replied: Number(interviewed || tested || rejected || reached.has("screening") || answered.has(application.id)),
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
  const refused = counted.filter(({ outcome }) => outcome.rejected);
  const after = { interview: refused.filter(({ outcome }) => outcome.interviewed).length,
    test: refused.filter((item) => !item.outcome.interviewed && item.tested).length };
  return {
    ...sum(counted),
    funnel: {
      tested: counted.filter((item) => item.tested).length,
      refusedAfter: { ...after, resume: refused.length - after.interview - after.test },
    },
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
