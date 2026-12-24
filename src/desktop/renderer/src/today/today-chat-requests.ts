import type { ApplicationNote, ApplicationRecord, InterviewRound, JdChatReference, ResumeChatReference } from "@desktop/types";
import { plainPageTitle, withoutAddresses } from "../../../../browser/plain-page-title.js";
import { buildInterviewQuestionsInstruction } from "../../../../job-assets/job-action-instruction.js";
import { labelled } from "../chat/request-label";
import { translateSentences } from "../i18n/host-sentences";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { interviewMaterials, jobWithText } from "./interview-materials";
import { STATUS_LABELS } from "../tracker/application-labels";
import { listAllApplications } from "../tracker/use-application-tracker";
import { fullTime, roleOf, roundLabel } from "./today-text";

const MAX_NOTES = 5;
const MAX_NOTE = 1_500;

/**
 * What to ask the model so that it can prepare one interview without looking anything up.
 * Without an interview id it is the next one, or the last one there was.
 */
export async function interviewPrepRequest(applicationId: string, interviewId?: string): Promise<string> {
  return (await interviewPrep(applicationId, interviewId)).text;
}

/** The request with what goes along with it: the saved job and the resume that was sent. */
export async function interviewPrep(
  applicationId: string, interviewId?: string,
): Promise<{ text: string; job?: JdChatReference; resume?: ResumeChatReference }> {
  const [applications, detail] = await Promise.all([listAllApplications(), desktopApi.tracker.overview()]);
  const application = applications.find((item) => item.id === applicationId) ?? await desktopApi.applications.get(applicationId);
  const mine = detail.interviews.filter((item) => item.applicationId === applicationId && item.status !== "canceled");
  const interview = mine.find((item) => item.id === interviewId) ?? nextOrLast(mine);
  const sameCompany = new Set(applications.filter((item) =>
    companyKey(item) === companyKey(application)).map((item) => item.id));
  const earlier = detail.notes
    .filter((note) => note.noteType === "interview" && note.content.trim() &&
      (note.applicationId === applicationId || sameCompany.has(note.applicationId)) &&
      (!interview || note.interviewRoundId !== interview.id))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, MAX_NOTES)
    .map((note) => noteLine(note, detail.interviews, applications, applicationId));
  // What the employer already did is part of the preparation, with or without notes about it.
  const before = mine.filter((item) => item.id !== interview?.id && item.scheduledAt &&
    Date.parse(item.scheduledAt) <= Date.now()).sort((left, right) => left.roundNumber - right.roundNumber);
  const test = interview?.interviewType === "assessment";
  const materials = await interviewMaterials(application);
  const request = [
    test ? translateFormat("请根据我的经历和「{company}」的岗位「{title}」，帮我准备笔试和测评：常考题型、要复习的知识点、复习顺序和几道练习题。", {
      company: plainPageTitle(application.companyName), title: plainPageTitle(roleOf(application)),
    }) : translateSentences(buildInterviewQuestionsInstruction(roleOf(application), application.companyName)),
    ...interview ? [roundFacts(interview)] : [],
    ...before.length ? [translateFormat("之前的面试：{rounds}", { rounds: before.map((item) =>
      `${roundLabel(item)} ${fullDay(item.scheduledAt!)}`).join("; ") })] : [],
    ...interview?.interviewer ? [translateFormat("面试官：{name}", { name: plainPageTitle(interview.interviewer) })] : [],
    ...materials.lines,
    ...earlier.length ? [`\n${translate("之前在这家公司的面试笔记（我自己记的，只作参考）：")}`, ...earlier] : [],
    ...interview ? [`\n${translate("写完以后，请帮我把这份准备存成这一轮的面试笔记，由我确认。")}`] : [],
  ].join("\n");
  const job = [plainPageTitle(application.companyName), plainPageTitle(roleOf(application))].filter(Boolean).join(" · ");
  const line = test ? "准备笔试：{what}" : "准备面试：{what}";
  const saved = jobWithText(application, await desktopApi.applications.references());
  const text = labelled(request, {
    // What is missing shows in the chat too, not only in what the model reads.
    ...materials.missing.length ? {
      line: "{what}", what: `${translateFormat(line, { what: job })}${translateFormat("（缺{missing}）", {
        missing: materials.missing.join(translate("、")),
      })}`,
    } : { line },
    doing: test ? "笔试准备" : "面试准备", company: application.companyName, role: roleOf(application),
  });
  return {
    text,
    ...saved ? { job: { jdId: saved.id, title: roleOf(application), action: "discuss" as const } } : {},
    ...materials.resume ? { resume: materials.resume } : {},
  };
}

/** Two wordings to send by hand; nothing runs in the background. */
export async function followUpRequest(applicationId: string): Promise<string> {
  const [application, detail] = await Promise.all([
    desktopApi.applications.get(applicationId), desktopApi.tracker.detail(applicationId),
  ]);
  const last = detail.interviews
    .filter((item) => item.status !== "canceled" && item.scheduledAt && Date.parse(item.scheduledAt) <= Date.now())
    .sort((left, right) => Date.parse(right.scheduledAt!) - Date.parse(left.scheduledAt!))[0];
  const { contact } = application as { contact?: string | null };
  const request = [
    translateFormat("请帮我给「{company}」写一句跟进，问问岗位「{title}」的进展。", {
      company: plainPageTitle(application.companyName), title: plainPageTitle(roleOf(application)),
    }),
    ...application.appliedAt ? [translateFormat("投递日期：{date}", { date: fullDay(application.appliedAt) })] : [],
    translateFormat("现在的阶段：{stage}", { stage: STATUS_LABELS[application.status] }),
    ...last ? [translateFormat("最近一次面试：{round}，{time}", { round: roundLabel(last), time: fullTime(last.scheduledAt!) })] : [],
    ...last?.interviewer ? [translateFormat("面试官：{name}", { name: plainPageTitle(last.interviewer) })] : [],
    ...contact ? [translateFormat("联系人：{name}", { name: plainPageTitle(contact) })] : [],
    `\n${translate("请给两版：一版是能直接发的微信短句，不超过 60 字；一版是带标题的邮件。只写上面的事实，语气自然有礼貌。不用建后台任务，也不用发送，我自己发。")}`,
  ].join("\n");
  return labelled(request, { line: "写跟进：{what}", doing: "写跟进", company: application.companyName, role: roleOf(application) });
}

function nextOrLast(interviews: readonly InterviewRound[]): InterviewRound | undefined {
  const time = (item: InterviewRound) => item.scheduledAt ? Date.parse(item.scheduledAt) : Number.POSITIVE_INFINITY;
  const open = interviews.filter((item) => item.status === "scheduled" && time(item) > Date.now());
  return [...open].sort((left, right) => time(left) - time(right))[0] ??
    [...interviews].sort((left, right) => right.roundNumber - left.roundNumber)[0];
}

function roundFacts(interview: InterviewRound): string {
  return translateFormat("这场面试：{facts}", { facts: [
    roundLabel(interview),
    interview.scheduledAt ? fullTime(interview.scheduledAt) : translate("时间待定"),
    ...interview.durationMinutes ? [translateFormat("{count} 分钟", { count: interview.durationMinutes })] : [],
  ].join(" · ") });
}

function noteLine(
  note: ApplicationNote, interviews: readonly InterviewRound[],
  applications: readonly ApplicationRecord[], applicationId: string,
): string {
  const round = interviews.find((item) => item.id === note.interviewRoundId);
  const other = note.applicationId === applicationId ? undefined
    : applications.find((item) => item.id === note.applicationId);
  // A note can hold what a mail or a page said.
  const content = withoutAddresses(note.content.trim());
  return `- ${[
    ...other ? [plainPageTitle(roleOf(other))] : [], ...round ? [roundLabel(round)] : [], fullDay(round?.scheduledAt ?? note.createdAt),
  ].join(" · ")}\n${content.length > MAX_NOTE ? `${content.slice(0, MAX_NOTE)}…` : content}`;
}

function fullDay(at: string): string {
  const day = new Date(at);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

const companyKey = (application: ApplicationRecord) => application.companyName.normalize("NFKC").trim().toLowerCase();
