/** Which replies make sense for one application right now, and the interview each of them is about. */
import type { InterviewRound } from "../tracker/child-types.js";
import { interviewEnd } from "../tracker/interview-reminders.js";
import type { ApplicationRecord } from "../tracker/types.js";
import type { AskItem, ReplyKind } from "./reply-types.js";

export interface ReplyContext {
  kinds: ReplyKind[];
  /** Undefined when the user has to choose, as with an offer: nothing is presumed. */
  suggested: ReplyKind | undefined;
  upcoming: InterviewRound | undefined;
  /** The last one that took place. */
  past: InterviewRound | undefined;
}

export interface ReplyContextInput {
  application: Pick<ApplicationRecord, "status" | "offer">;
  /** The interviews of this application. */
  interviews: readonly InterviewRound[];
  /** The interview the user was at, when there is one. */
  interviewId?: string | undefined;
  /** A message was just received and saved. */
  answering?: boolean;
  now: number;
}

export function replyContext({ application, interviews, interviewId, answering, now }: ReplyContextInput): ReplyContext {
  const live = interviews.filter((item) => item.status !== "canceled");
  const time = (item: InterviewRound) => item.scheduledAt ? interviewEnd(item) : Number.POSITIVE_INFINITY;
  const ahead = live.filter((item) => item.status === "scheduled" && time(item) > now).sort((a, b) => time(a) - time(b));
  const behind = live.filter((item) => !ahead.includes(item)).sort((a, b) => b.roundNumber - a.roundNumber);
  const picked = live.find((item) => item.id === interviewId);
  const upcoming = picked && ahead.includes(picked) ? picked : ahead[0];
  const past = picked && behind.includes(picked) ? picked : behind[0];
  const { status } = application;
  const offered = status === "offer";
  const open = status === "applied" || status === "screening" || status === "interviewing";
  // An application nobody has answered has no interview to arrange or ask about.
  const talking = Boolean(upcoming) || status === "screening" || status === "interviewing";
  const kinds: ReplyKind[] = [
    ...offered ? ["accept", "negotiate", "extend", "decline"] as const : [],
    ...upcoming?.scheduledAt ? ["confirm"] as const : [],
    ...talking && open ? ["times"] as const : [],
    ...talking ? ["ask"] as const : [],
    ...past && past.interviewType !== "assessment" && (open || offered) ? ["thanks"] as const : [],
    ...open ? ["follow_up"] as const : [],
    ...open ? ["withdraw"] as const : [],
  ];
  const recent = past?.scheduledAt && now - interviewEnd(past) < 3 * 86_400_000;
  const wanted: ReplyKind | undefined = offered ? undefined
    : picked && picked === past && !upcoming ? "thanks"
    : upcoming ? upcoming.scheduledAt ? "confirm" : "times"
    : answering && status !== "applied" ? "times"
    : recent ? "thanks" : "follow_up";
  return { kinds, suggested: wanted && kinds.includes(wanted) ? wanted : offered ? undefined : kinds[0], upcoming, past };
}

/** What is still unknown about an interview. */
export function missingDetails(interview: InterviewRound | undefined): AskItem[] {
  if (!interview) return [];
  const place = interview.locationOrLink?.trim();
  const onsite = interview.interviewType === "onsite";
  return [
    ...interview.scheduledAt ? [] : ["time"] as const,
    ...place ? [] : [onsite ? "place" : "link"] as const,
    ...interview.durationMinutes ? [] : ["duration"] as const,
    ...interview.interviewType === "other" ? ["format"] as const : [],
  ];
}
