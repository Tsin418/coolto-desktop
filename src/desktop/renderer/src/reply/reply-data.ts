/** What a reply is written from: the application, its interviews, the user's name and the job's language. */
import type { ApplicationRecord, DesktopApi, InterviewRound } from "@desktop/types";
import { replyContext, type ReplyContext } from "../../../../reply/reply-context.js";
import { replyLanguage, type ReplySource } from "../../../../reply/reply-source.js";
import type { ReplyLang } from "../../../../reply/reply-types.js";
import type { ReplyRequest } from "./open-reply.js";
import { sourceFor } from "./reply-memory.js";

export interface ReplyData {
  application: ApplicationRecord;
  /** Of every application: they are all in the way of a new time. */
  interviews: InterviewRound[];
  context: ReplyContext;
  name: string;
  phone: string;
  source: ReplySource;
  lang: ReplyLang;
}

export async function readReplyData(
  api: Pick<DesktopApi, "applications" | "tracker" | "profile" | "apply">, request: ReplyRequest, now: number,
): Promise<ReplyData> {
  const application = await api.applications.get(request.applicationId);
  const [detail, profile, posting] = await Promise.all([
    api.tracker.overview(),
    api.profile.get().catch(() => undefined),
    // Only the language is taken from it: the plain texts of a job are written in the job's.
    application.jdId ? api.apply.get(application.jdId).catch(() => undefined) : undefined,
  ]);
  const own = detail.interviews.filter((item) => item.applicationId === application.id);
  const job = posting?.templates.web.body || `${application.companyName} ${application.roleName}`;
  return {
    application, interviews: detail.interviews,
    context: replyContext({
      application, interviews: own, interviewId: request.interviewId, answering: request.notice !== undefined, now,
    }),
    name: profile?.fullName?.trim() ?? "", phone: profile?.phone?.trim() ?? "",
    source: sourceFor(application.id, request.notice),
    lang: replyLanguage(request.notice ?? "", job),
  };
}
