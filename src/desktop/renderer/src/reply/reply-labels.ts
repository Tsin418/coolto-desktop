import type { AskItem, ReplyKind } from "../../../../reply/reply-types.js";

export const KIND_LABELS: Readonly<Record<ReplyKind, string>> = {
  confirm: "确认参加", times: "改个时间", ask: "问清安排", thanks: "面试后致谢", follow_up: "问问进展",
  accept: "接受 Offer", negotiate: "谈薪资", extend: "晚几天答复", decline: "婉拒 Offer", withdraw: "退出流程",
};

export const ASK_LABELS: Readonly<Record<AskItem, string>> = {
  time: "面试时间", place: "地点", link: "会议链接", duration: "时长", format: "形式", interviewer: "面试官",
};
