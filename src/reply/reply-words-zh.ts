/** Replies in Chinese. They promise nothing the user has not written down. */
import { dayText, rangeText, sharedZoneText, timeText, zoneText } from "./reply-time.js";
import type { AskItem, ReplyFacts, ReplyKind, ReplyLength, ReplyText } from "./reply-types.js";

const ASKED: Readonly<Record<AskItem, string>> = {
  time: "面试的具体时间", place: "面试地点", link: "会议链接", duration: "预计时长", format: "面试形式（现场、视频还是电话）",
  interviewer: "面试官是哪位",
};

export function writeChinese(kind: ReplyKind, length: ReplyLength, facts: ReplyFacts): ReplyText {
  const parts = BODIES[kind](facts, length === "mail");
  const hello = facts.contact ? `${facts.contact}，您好：` : "您好：";
  if (length === "short") {
    const who = facts.name ? `我是${facts.name}。` : "";
    return { subject: "", body: [`${hello.slice(0, -1)}！${who}`, ...parts].join("") };
  }
  const who = facts.name ? `我是${facts.name}。` : "";
  const [first, ...rest] = parts;
  const sign = ["祝好", facts.name, facts.phone].filter(Boolean).join("\n");
  return {
    subject: [named(facts, SUBJECTS[kind]), facts.role, facts.name].filter(Boolean).join("-"),
    body: [hello, `${who}${first ?? ""}`, ...rest.map((line) => line.trim()), sign].filter(Boolean).join("\n\n"),
  };
}

const SUBJECTS: Readonly<Record<ReplyKind, string>> = {
  confirm: "确认参加", times: "面试时间", ask: "咨询面试安排", thanks: "面试感谢", follow_up: "咨询进展",
  accept: "接受 Offer", negotiate: "关于薪资", extend: "申请延长答复期限", decline: "回复 Offer", withdraw: "退出招聘流程",
};

function job({ company, role }: ReplyFacts): string {
  const where = company || "贵司";
  if (!role) return `${where}的岗位`;
  // Between two Chinese names a 的 only piles up; after other letters it keeps them apart.
  const joint = /[\p{Script=Han}）]$/u.test(where) ? "" : "的";
  return `${where}${joint}${role}${/(?:岗|岗位|职位)$/u.test(role) ? "" : "岗位"}`;
}

/** A written test is not called an interview. */
const named = (facts: ReplyFacts, words: string) =>
  facts.interview?.type === "assessment" ? words.replace(/面试(?!官)/u, "笔试") : words;

function round({ interview }: ReplyFacts): string {
  if (!interview) return "面试";
  const named: Partial<Record<string, string>> = {
    assessment: "笔试", hr: "HR 面试", technical: "技术面试", phone: "电话面试", video: "视频面试", onsite: "现场面试",
  };
  return named[interview.type] ?? "面试";
}

/** "12月28日（周一）14:00（北京时间）的视频面试" */
function planned(facts: ReplyFacts): string {
  const { interview } = facts;
  if (interview?.start === undefined) return round(facts);
  return `${timeText(interview.start, interview.timeZone, "zh")}（${zoneText(interview.timeZone, interview.start, "zh")}）的${round(facts)}`;
}

type Body = (facts: ReplyFacts, mail: boolean) => string[];

const BODIES: Readonly<Record<ReplyKind, Body>> = {
  confirm: (facts) => facts.moving ? [
    facts.moving === "agree" ? `关于${job(facts)}的时间，改到${planned(facts)}没有问题，我会准时参加。`
      : `关于${job(facts)}的时间，改后的时间我不太方便，能否仍按原来的安排，即${planned(facts)}进行？`,
    "麻烦您了，谢谢！",
  ] : [
    facts.picked ? `关于${job(facts)}的${round(facts)}时间，我选${planned(facts)}，届时准时参加。` :
    `收到${job(facts)}的${round(facts) === "笔试" ? "笔试" : "面试"}通知，我会准时参加${planned(facts)}。`,
    "期待交流，谢谢！",
  ],
  times: (facts, mail) => {
    const moving = facts.interview?.start !== undefined;
    const lead = moving ? `很抱歉，${planned(facts)}我临时无法参加。` : `关于${job(facts)}的${round(facts)}时间，`;
    if (!facts.slots.length) return [`${lead}${moving ? "能否另约一个时间？" : "想和您约一个时间。"}`, "麻烦您了，谢谢！"];
    const zone = sharedZoneText(facts.zone, facts.slots, "zh");
    const times = facts.slots.map((slot) => rangeText(slot, facts.zone, "zh"));
    const offer = moving ? "能否改到以下任一时间" : "以下时间我都可以";
    return [
      mail ? `${lead}${offer}（${zone}）${moving ? "？" : "："}\n${times.map((time, index) => `${index + 1}. ${time}`).join("\n")}`
        : `${lead}${offer}（${zone}）：${times.join("；")}${moving ? "？" : "。"}`,
      "如都不合适，您说个时间我来配合。麻烦您了，谢谢！",
    ];
  },
  ask: (facts) => {
    const items = facts.missing.map((item) => named(facts, ASKED[item]));
    const what = items.length > 1 ? `${items.slice(0, -1).join("、")}和${items.at(-1)}` : items[0] ?? "具体安排";
    return [`关于${job(facts)}：${planned(facts)}，想向您确认一下${what}。`, "谢谢！"];
  },
  thanks: (facts, mail) => [
    `感谢您抽时间进行${job(facts)}的${round(facts)}。`,
    mail ? "和您交流让我对这个岗位有了更具体的了解，我依然很期待这个机会。如需补充材料，请随时告诉我。" : "我依然很期待这个机会，需要补充材料请随时告诉我。",
  ],
  follow_up: (facts) => {
    const sent = facts.appliedAt === undefined ? "" : `我在${new Date(facts.appliedAt).getMonth() + 1}月${new Date(facts.appliedAt).getDate()}日`;
    const since = facts.interview?.start !== undefined
      ? `${new Date(facts.interview.start).getMonth() + 1}月${new Date(facts.interview.start).getDate()}日参加了${job(facts)}的${round(facts)}，`
      : `${sent ? `${sent}投递了` : "我投递了"}${job(facts)}，`;
    return [
      `${facts.interview?.start !== undefined ? "我在" : ""}${since}想了解一下目前的进展。`,
      "我对这个机会依然很感兴趣，期待您的回复，谢谢！",
    ];
  },
  accept: (facts) => [
    `非常感谢，我很高兴接受${job(facts)}的 Offer。`,
    [
      facts.salary ? `我记下的薪资是${facts.salary}，如有出入请指正。` : "",
      facts.startDate ? `我记下的入职日期是${dayText(facts.startDate, "zh")}，如需调整请告诉我。` : "",
    ].join(""),
    "后续的材料和流程请告诉我，期待加入！",
  ],
  // No other employer is named and no figure is made up: what is missing stays blank for the user.
  negotiate: (facts) => [
    `非常感谢${job(facts)}的 Offer，我很期待加入。`,
    `${facts.salary ? `目前给出的薪资是${facts.salary}。` : ""}结合岗位职责和我的经验，想和您商量一下薪资，能否调整到${facts.wanted?.trim() || "____"}？`,
    "如果有其他可以调整的部分，也欢迎告诉我。期待您的回复，谢谢！",
  ],
  extend: (facts) => [
    `非常感谢${job(facts)}的 Offer。`,
    `我需要一点时间认真考虑${facts.replyBy ? `，目前的答复期限是${dayText(facts.replyBy, "zh")}` : ""}，` +
      (facts.extendTo ? `能否${facts.replyBy ? "" : "将答复期限"}延长到${dayText(facts.extendTo, "zh")}？`
        : `能否${facts.replyBy ? "" : "将答复期限"}宽限几天？`),
    "感谢理解，期待您的回复。",
  ],
  decline: (facts) => [
    `非常感谢${job(facts)}的 Offer。`, "经过认真考虑，我决定不接受这次的机会，很抱歉。",
    "感谢您和团队付出的时间，祝一切顺利。",
  ],
  withdraw: (facts) => [
    `经过考虑，我决定退出${job(facts)}的招聘流程。`,
    facts.interview?.start === undefined ? "" : `${planned(facts)}请帮忙取消。`,
    "感谢您付出的时间，祝一切顺利。",
  ].filter(Boolean),
};
