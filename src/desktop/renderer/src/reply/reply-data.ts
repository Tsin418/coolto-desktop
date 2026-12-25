/** What a reply is written from: the application, its interviews, the user's name and the job's language. */
import type { ApplicationRecord, DesktopApi, InterviewRound } from "@desktop/types";
import { calledOff } from "../../../../tracker/called-off.js";
import { replyContext, type ReplyContext } from "../../../../reply/reply-context.js";
import { replyLanguage, type ReplySource } from "../../../../reply/reply-source.js";
import type { ReplyLang } from "../../../../reply/reply-types.js";
import type { ReplyRequest } from "./open-reply.js";
import { sourceFor } from "./reply-memory.js";

export interface ReplyData {
  application: ApplicationRecord;
  /** Of every application: all are in the way of a new time, but not one a refusal called off. */
  interviews: InterviewRound[];
  /** Company and role by application id, to name what a proposed time runs into. */
  names: ReadonlyMap<string, string>;
  context: ReplyContext;
  name: string;
  phone: string;
  source: ReplySource;
  lang: ReplyLang;
}

export async function readReplyData(
  api: Pick<DesktopApi, "applications" | "tracker" | "profile" | "apply" | "replySources">, request: ReplyRequest, now: number,
): Promise<ReplyData> {
  const application = await api.applications.get(request.applicationId);
  const [detail, profile, posting, saved, source] = await Promise.all([
    api.tracker.overview(),
    api.profile.get().catch(() => undefined),
    // Only the language is taken from it: the plain texts of a job are written in the job's.
    application.jdId ? api.apply.get(application.jdId).catch(() => undefined) : undefined,
    // Only for the names in a warning; the reply is written without them too.
    Promise.resolve().then(() => api.applications.list({ limit: 500 })).then((page) => page.items, () => []),
    sourceFor(api, application.id, request.notice),
  ]);
  const own = request.proposed ? [proposedInterview(application.id, request.proposed)]
    : detail.interviews.filter((item) => item.applicationId === application.id);
  const status = new Map(saved.map((item) => [item.id, item.status]));
  const job = posting?.templates.web.body || `${application.companyName} ${application.roleName}`;
  return {
    application, interviews: detail.interviews.filter((item) => !calledOff(item, status.get(item.applicationId), now)),
    names: new Map(saved.map((item) => [item.id, `${item.companyName} · ${item.roleName}`])),
    context: replyContext({
      application, interviews: own, interviewId: request.proposed ? PROPOSED : request.interviewId,
      answering: request.notice !== undefined, now,
    }),
    name: profile?.fullName?.trim() ?? "", phone: profile?.phone?.trim() ?? "",
    source,
    lang: replyLanguage(request.notice ?? "", job),
  };
}

/** The id of the interview that stands for an offered time; it is not stored anywhere. */
export const PROPOSED = "proposed";

function proposedInterview(applicationId: string, offered: NonNullable<ReplyRequest["proposed"]>): InterviewRound {
  return {
    id: PROPOSED, applicationId, roundNumber: 1, interviewType: offered.type, status: "scheduled",
    scheduledAt: offered.start ? new Date(offered.start).toISOString() : null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, durationMinutes: offered.minutes,
    locationOrLink: null, interviewer: null, entityVersion: 0, createdAt: "", updatedAt: "", deletedAt: null,
    syncStatus: "clean",
  };
}
