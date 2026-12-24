import type { JsonValue } from "./json-types.js";

/** One sentence of the review. The window translates the text and fills in the values. */
export interface TaskReviewLine {
  text: string;
  values?: Record<string, string | number | string[]>;
}

/** What the user reads before a task starts. */
export interface AgentTaskReview {
  goal: string;
  does: TaskReviewLine[];
  doesNot: TaskReviewLine[];
  stops: TaskReviewLine[];
  details: Array<{ label: string; line: TaskReviewLine }>;
}

export interface TaskReviewInput {
  goal: string;
  allowedDomains: string[];
  allowedActions: string[];
  jobCriteria: Record<string, JsonValue>;
  assetPolicy: Record<string, JsonValue>;
  connectorPolicy?: Record<string, JsonValue> | undefined;
  expiresAt: string;
}

const LAST_STEP: TaskReviewLine = { text: "不提交申请、不发消息：最后一步都由你来点" };
const NO_SIGN_IN: TaskReviewLine = { text: "不登录、不填密码和验证码：遇到时停下来等你" };
const OTHER_SITES: TaskReviewLine = { text: "不打开其他网站" };

export function agentTaskReview(input: TaskReviewInput): AgentTaskReview {
  const kind = input.jobCriteria.loopKind;
  const part = kind === "resume_job_apply" ? jobSearch(input)
    : kind === "mail_app_schedule" ? inboxCheck(input) : anyTask(input);
  return {
    goal: input.goal,
    does: part.does,
    doesNot: part.doesNot,
    stops: [
      { text: part.ends },
      { text: "最晚到 {time}，到时自动停止", values: { time: input.expiresAt } },
      { text: kind === "mail_app_schedule" ? "关掉 Coolto 就暂停，下次打开接着做"
        : "关掉 Coolto 就停下；做到一半的，下次打开后点「继续」" },
      { text: "你随时可以在任务页停掉它" },
    ],
    details: [
      ...(part.details ?? []),
      ...(opensSites(input)
        ? [{ label: "能打开的网站", line: { text: "{sites}", values: { sites: input.allowedDomains } } }] : []),
      { label: "保留时间", line: { text: "看过的网页内容保留 7 天，操作记录保留 90 天" } },
      { label: "费用", line: { text: "使用你自己的 AI 接口，由你的服务商计费" } },
    ],
  };
}

interface TaskPart {
  does: TaskReviewLine[];
  doesNot: TaskReviewLine[];
  ends: string;
  details?: AgentTaskReview["details"];
}

function jobSearch(input: TaskReviewInput): TaskPart {
  const sources = Array.isArray(input.jobCriteria.sources) ? input.jobCriteria.sources : [];
  const companies = sources.flatMap((source) => source && typeof source === "object" &&
    !Array.isArray(source) && typeof source.company === "string" ? [source.company] : []);
  return {
    does: [
      { text: "在「{companies}」的公开招聘页找岗位", values: { companies } },
      { text: "用简历「{resume}」逐个比对，写下匹配分和理由", values: { resume: resumeTitle(input) } },
      { text: "合适的岗位，打开申请页帮你填好" },
      { text: "遇到拿不准的问题先问你" },
    ],
    doesNot: [LAST_STEP, NO_SIGN_IN, OTHER_SITES],
    ends: "岗位都看完、你也处理完之后就结束",
    details: [{ label: "合适的标准", line: { text: "匹配分 80 以上" } }],
  };
}

function inboxCheck(input: TaskReviewInput): TaskPart {
  const policy = input.connectorPolicy ?? {};
  const minutes = typeof policy.pollIntervalMinutes === "number" ? policy.pollIntervalMinutes : 15;
  const connected = Array.isArray(policy.mailConnectionIds) && policy.mailConnectionIds.length > 0;
  const webmail = policy.browserWebmail === true;
  const sent = Array.isArray(policy.scheduleMailDirections) &&
    policy.scheduleMailDirections.includes("sent");
  return {
    does: [
      minutes % 60 === 0
        ? { text: "每 {hours} 小时看一次新邮件", values: { hours: minutes / 60 } }
        : { text: "每 {minutes} 分钟看一次新邮件", values: { minutes } },
      ...(connected ? [{ text: "读取你连接的邮箱里的求职邮件" }] : []),
      ...(webmail ? [{ text: "在内置浏览器里读你打开的那封求职邮件，不会自己翻看收件箱" }] : []),
      ...(sent ? [{ text: "也看你发出的求职邮件" }] : []),
      { text: "认出面试、笔试、录用和拒信，整理好等你确认" },
    ],
    doesNot: [
      { text: "不发送、回复、移动或删除邮件" },
      { text: "不直接改你的投递和面试安排：每一条都先问你" },
      ...(webmail ? [NO_SIGN_IN, OTHER_SITES] : []),
    ],
    ends: "会一直定期检查，直到你停掉它",
  };
}

function anyTask(input: TaskReviewInput): TaskPart {
  const actions = new Set(input.allowedActions);
  const can = (...names: string[]) => names.some((name) => actions.has(name));
  const web = opensSites(input);
  const does: TaskReviewLine[] = [
    ...(web ? [{ text: "打开并查看这些网站：{sites}", values: { sites: input.allowedDomains } }] : []),
    ...(web && can("browser.write") ? [{ text: "在这些网站上帮你填写" }] : []),
    ...(web && can("browser.download") ? [{ text: "下载需要的文件" }] : []),
    ...(can("browser.submit") ? [{ text: "把申请准备好，交给你检查和提交" }] : []),
    ...(can("jobs.search", "jobs.evaluate") ? [{ text: "找公开岗位，和你的经历比对" }] : []),
    ...(can("resume.read", "experience.read", "answers.read")
      ? [{ text: "读取你的简历、经历和常用回答" }] : []),
    ...(can("mail.read") ? [{ text: "读取你的求职邮件" }] : []),
    ...(can("jd.write", "tracker.application.create", "tracker.application.update",
      "tracker.interview.update", "answers.prepare")
      ? [{ text: "把岗位、投递和面试的更新整理好，等你确认后保存" }] : []),
  ];
  return {
    does: does.length ? does : [{ text: "只整理这台电脑上的资料" }],
    doesNot: [LAST_STEP, ...(web ? [NO_SIGN_IN, OTHER_SITES] : [{ text: "不打开任何网站" }])],
    ends: "做完就结束",
  };
}

function opensSites({ allowedDomains, allowedActions }: TaskReviewInput): boolean {
  return allowedDomains.length > 0 && allowedActions.some((action) => action.startsWith("browser."));
}

function resumeTitle(input: TaskReviewInput): string {
  const title = input.assetPolicy.resumeTitle;
  return typeof title === "string" ? title : "";
}
