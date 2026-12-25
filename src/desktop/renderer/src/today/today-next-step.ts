import { meetingAccess } from "../../../../tracker/meeting-link.js";
import { taskName } from "../../../../tracker/deadlines.js";
import { endOfDay, type TodayAgenda, type TodayDeadline, type TodayInterview } from "../../../../tracker/today-agenda.js";
import { arrivedTogether } from "../../../../tracker/today-follow-up.js";
import { translate, translateFormat } from "../i18n/locale";
import { dayLabel, jobName, roundLabel, timeLabel, untilLabel } from "./today-text";

const HOUR = 3_600_000;
const PREPARE_WITHIN = 48 * HOUR;

export type TodaySectionId = "results" | "held" | "reminders" | "followUps" | "wrapUp" | "booking";
export type TodayStepAction =
  | { kind: "join"; url: string }
  | { kind: "open"; applicationId: string; interviewId: string }
  | { kind: "prepare" | "reschedule"; applicationId: string; interviewId: string }
  | { kind: "section"; section: TodaySectionId }
  | { kind: "apply"; jdId: string }
  | { kind: "connect" | "resume" | "jobs" };

export interface TodayStep { title: string; detail: string; button: string; action: TodayStepAction }

export interface TodaySetup {
  aiReady: boolean;
  hasResume: boolean;
  hasJobs: boolean;
  hasApplications: boolean;
}

/** The one thing worth doing first, by where the user stands. */
export function nextStep(agenda: TodayAgenda, setup: TodaySetup, heldCount: number, now: number): TodayStep {
  const soon = agenda.interviews[0];
  // Whatever else waits, an interview of today is what the day is about.
  if (soon && (soon.start - now < HOUR || soon.start < endOfDay(now))) {
    const { url } = meetingAccess(soon.interview.locationOrLink);
    const target = { applicationId: soon.application.id, interviewId: soon.interview.id };
    return {
      title: translateFormat("{company}的面试：{when}", {
        company: soon.application.companyName, when: untilLabel(soon.start, soon.end, now),
      }),
      detail: `${timeLabel(soon.start, now)} · ${roundLabel(soon.interview)}`,
      ...url ? { button: translate("进入会议"), action: { kind: "join", url } }
        : { button: translate("查看面试"), action: { kind: "open", ...target } },
    };
  }
  // Somebody who keeps track without a model chose that: what is due leads, not the setup.
  const byHand = !setup.aiReady && setup.hasApplications;
  if (!setup.aiReady && !byHand) return step("先连接你的 AI 模型", "填好自己的 API，就能找岗位、改简历、写沟通消息。", "连接模型", { kind: "connect" });
  if (!setup.hasResume && !byHand) return step("放进你的简历", "有了简历，才能挑岗位和投递。", "导入简历", { kind: "resume" });
  // Then what cannot be caught up on after today or tomorrow; old results and reminders can wait a day.
  // Two interviews at one time are moved by writing to one employer, and the sooner the better.
  return (heldCount ? waitingForUser(agenda, heldCount) : undefined) ?? overlapping(agenda, endOfDay(now, 1), now) ??
    toBook(agenda, endOfDay(now, 1)) ?? closingSoon(agenda, now, byHand) ??
    overlapping(agenda, Number.POSITIVE_INFINITY, now) ?? waitingForUser(agenda, heldCount) ?? toBook(agenda, Number.POSITIVE_INFINITY) ?? leftOpen(agenda) ?? ahead(agenda, now, byHand) ?? (setup.hasApplications || setup.hasJobs
    ? step("今天没有要处理的事", "可以再找几个合适的岗位。", "找岗位", { kind: "jobs" })
    : step("去找第一个岗位", "说说想找什么，或者粘贴一个岗位链接。", "找岗位", { kind: "jobs" }));
}

/** The first pair that runs at once; the later one is offered to be moved. */
function overlapping({ interviews }: TodayAgenda, until: number, now: number): TodayStep | undefined {
  const later = interviews.find((item) => item.clash?.overlaps && item.clash.start <= item.start &&
    item.clash.start < until && item.interview.interviewType !== "assessment");
  if (!later?.clash) return undefined;
  return {
    title: translateFormat("{first}和{second}的面试时间撞了", {
      first: later.clash.application.companyName, second: later.application.companyName,
    }),
    detail: translateFormat("{when} · 给 {company} 写一句改时间", {
      when: timeLabel(later.start, now), company: later.application.companyName,
    }),
    button: translate("改个时间"),
    action: { kind: "reschedule", applicationId: later.application.id, interviewId: later.interview.id },
  };
}

/** What is over after tomorrow: a last day, or an interview of tomorrow nothing was prepared for. */
function closingSoon(agenda: TodayAgenda, now: number, byHand: boolean): TodayStep | undefined {
  const until = endOfDay(now, 1);
  const closing = agenda.deadlines[0];
  const interview = agenda.interviews.find((item) => !item.prepared && item.start < until);
  if (interview && !(closing && closing.at < interview.start)) return prepareStep(interview, now, byHand);
  return closing && closing.at < until ? deadlineStep(closing, now) : undefined;
}

/** A time still to be booked; before `until` when its last day is that close. */
function toBook({ booking }: TodayAgenda, until: number): TodayStep | undefined {
  const first = booking?.find((item) => until === Number.POSITIVE_INFINITY || Boolean(item.reminder.dueAt) && item.due < until);
  if (!first) return undefined;
  return {
    title: translate("还有面试时间要你去选"),
    detail: translateFormat("{company} 让你自己选面试时间。", { company: first.application.companyName }),
    button: translate("去看看"), action: { kind: "section", section: "booking" },
  };
}

/** What already happened and only the user knows how it went. */
function waitingForUser(agenda: TodayAgenda, heldCount: number): TodayStep | undefined {
  const late = agenda.reminders.filter((item) => item.late).length;
  if (heldCount) return counted("有 {count} 个投递要你核对", heldCount, "在网站上到底投出去了没有，只有你能确认。", "去核对", "held");
  if (agenda.results.length) {
    return counted("有 {count} 场面试还没记结果", agenda.results.length, "记一下结果，后面该做什么就清楚了。", "记结果", "results");
  }
  return late ? counted("有 {count} 条提醒到期了", late, "做完就勾掉，来不及就推迟。", "看提醒", "reminders") : undefined;
}

/** After an accepted offer, closing what is left comes before looking for more. */
function leftOpen({ wrapUp }: TodayAgenda): TodayStep | undefined {
  if (!wrapUp) return undefined;
  return {
    title: translateFormat("已接受 {company} 的 Offer", { company: wrapUp.accepted.companyName }),
    detail: translateFormat("还有 {count} 项没收尾。", { count: wrapUp.offers.length + wrapUp.interviews.length }),
    button: translate("去收尾"), action: { kind: "section", section: "wrapUp" },
  };
}

/** What is worth starting now. */
function ahead(agenda: TodayAgenda, now: number, byHand: boolean): TodayStep | undefined {
  const interview = agenda.interviews.find((item) => !item.prepared && item.start - now < PREPARE_WITHIN);
  if (interview) return prepareStep(interview, now, byHand);
  const deadline = agenda.deadlines[0];
  if (deadline) return deadlineStep(deadline, now);
  const job = agenda.jobs[0];
  if (job) {
    return {
      title: translateFormat("有 {count} 个岗位还没投", { count: agenda.jobs.length }),
      detail: translateFormat("先投「{job}」", { job: job.company ? `${job.company} · ${job.title}` : job.title }),
      button: translate("去投递"), action: { kind: "apply", jdId: job.id },
    };
  }
  const { apart, together } = arrivedTogether(agenda.followUps);
  if (apart.length) return counted("有 {count} 个投递该跟进了", apart.length, "很久没动静，问一句或者放下它。", "看看", "followUps");
  return together.length
    ? counted("导入的 {count} 个旧投递还没有消息", together.length, "不急，有空点开看看，放下的可以一起标掉。", "看看", "followUps")
    : undefined;
}

function prepareStep({ application, interview, start }: TodayInterview, now: number, byHand: boolean): TodayStep {
  const test = interview.interviewType === "assessment";
  // Preparing is the model's work; without one the interview itself is what to look at.
  if (byHand) {
    return {
      title: translateFormat("{company}的面试：{when}", { company: application.companyName, when: dayLabel(start, now) }),
      detail: `${timeLabel(start, now)} · ${roundLabel(interview)}`,
      button: translate("查看面试"), action: { kind: "open", applicationId: application.id, interviewId: interview.id },
    };
  }
  return {
    title: translateFormat(test ? "准备{company}的笔试" : "准备{company}的面试", { company: application.companyName }),
    detail: `${timeLabel(start, now)} · ${roundLabel(interview)}`,
    button: translate(test ? "准备笔试" : "准备面试"),
    action: { kind: "prepare", applicationId: application.id, interviewId: interview.id },
  };
}

function deadlineStep(deadline: TodayDeadline, now: number): TodayStep {
  const day = { day: dayLabel(deadline.at, now) };
  if ("job" in deadline) {
    return {
      title: translateFormat("「{job}」{day}截止投递", { job: deadline.job.title, ...day }),
      detail: deadline.job.company ?? "", button: translate("去投递"), action: { kind: "apply", jdId: deadline.job.id },
    };
  }
  const { application } = deadline;
  const offer = deadline.deadline.kind === "offer";
  return {
    title: offer ? translateFormat("{company}的 Offer {day}前要答复", { company: application.companyName, ...day })
      : translateFormat("{day}截止：{task}", { ...day, task: taskName(deadline.deadline.reminder!) }),
    detail: jobName(application), button: offer ? translate("查看 Offer") : translate("查看投递"),
    action: { kind: "open", applicationId: application.id, interviewId: "" },
  };
}

function step(title: string, detail: string, button: string, action: TodayStepAction): TodayStep {
  return { title: translate(title), detail: translate(detail), button: translate(button), action };
}

function counted(title: string, count: number, detail: string, button: string, section: TodaySectionId): TodayStep {
  return {
    title: translateFormat(title, { count }), detail: translate(detail), button: translate(button),
    action: { kind: "section", section },
  };
}
