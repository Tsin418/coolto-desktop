import { namesCompany, namesCompanyInShort, rolesNamed } from "../../../inbox-signals/mail-company.js";
import type { MailApplicationMatch } from "../../../inbox-signals/mail-update-types.js";
import { noticeSource } from "../../../inbox-signals/notice-source.js";
import { savedApplications } from "../../../inbox-signals/saved-applications.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { trackerSchedule, type ScheduleEntry } from "../../../inbox-signals/tracker-schedule.js";
import type { InterviewRound, Reminder } from "../../../tracker/child-types.js";
import { isIanaTimeZone, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";

const SHOWN = 20;

export interface TrackerSearchResult {
  items: MailApplicationMatch[];
  total: number;
  /** Only when days were asked for: interviews and reminders of all applications, by time. */
  schedule?: ScheduleEntry[];
}

export interface TrackerSearchSource {
  applications: Pick<ApplicationSyncStore, "listApplications">;
  interviews: { list(applicationId?: string): Promise<InterviewRound[]> };
  reminders: { list(applicationId?: string): Promise<Reminder[]> };
  references: TrackerReferences;
  userTexts(): string[];
  deviceZone: string;
  now(): number;
}

/** The saved applications, those the user's messages name first, with their interviews and reminders. */
export async function searchTracker(
  source: TrackerSearchSource, query: { query?: string; days?: number },
): Promise<TrackerSearchResult> {
  const { references, deviceZone } = source;
  const [saved, interviews, reminders] = await Promise.all([
    savedApplications(source.applications, query.query),
    source.interviews.list(), source.reminders.list(),
  ]);
  const texts = source.userTexts();
  const spoken = texts.filter((text) => noticeSource(text) === "user");
  const live = saved.filter((item) => !item.deletedAt);
  const roles = rolesNamed(texts, live.map((item) => item.roleName));
  const matches = live
    .map((item, index) => ({
      item, roleInMail: roles[index]!,
      namedInMail: namesCompany(texts, item.companyName) || namesCompanyInShort(spoken, item.companyName),
    }))
    .sort((left, right) => rank(right) - rank(left));
  const items = matches.slice(0, SHOWN).map(({ item, namedInMail, roleInMail }): MailApplicationMatch => ({
    applicationRef: references.application(item.id),
    companyName: item.companyName, roleName: item.roleName, status: item.status,
    appliedAt: item.appliedAt, pendingConfirmation: item.pendingConfirmation, namedInMail, roleInMail,
    interviews: interviews.filter((round) => round.applicationId === item.id).map((round) => ({
      interviewRef: references.interview(round.id),
      roundNumber: round.roundNumber, interviewType: round.interviewType,
      startsAt: round.scheduledAt && isIanaTimeZone(round.timezone)
        ? wallTimeOf(round.scheduledAt, round.timezone).replace("T", " ") : round.scheduledAt,
      timezone: round.timezone, status: round.status,
    })),
    reminders: reminders.filter((reminder) => reminder.applicationId === item.id && reminder.status === "scheduled")
      .map(({ title, remindAt }) => ({ title, remindAt: wallTimeOf(remindAt, deviceZone).replace("T", " ") })),
  }));
  return {
    items, total: matches.length,
    ...query.days ? { schedule: trackerSchedule({ applications: live, interviews, reminders },
      { days: query.days, now: source.now(), deviceZone, references }) } : {},
  };
}

/** The company and its role, then the company, then a role that other companies have too. */
function rank(value: { namedInMail: boolean; roleInMail: boolean }): number {
  return Number(value.namedInMail) * 2 + Number(value.roleInMail);
}
