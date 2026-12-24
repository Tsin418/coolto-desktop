import type { FoundNoticeView, MailNoticeKind } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";
import { timeLabel } from "../today/today-text";

const NEWS: Record<MailNoticeKind, string> = {
  interview: "可能是面试通知",
  changed: "可能是面试改期",
  canceled: "可能是面试取消",
  test: "可能是笔试通知",
  offer: "可能是 Offer",
  rejected: "可能是没通过的通知",
};

const LONGEST = 60;

/** "可能是面试通知：星河科技，周三 14:00" */
export function foundNoticeTitle(item: FoundNoticeView, now: number): string {
  const named = item.companyName || item.subject;
  // A subject of hundreds of letters would push the time and the other mails away.
  const about = named.length > LONGEST ? `${named.slice(0, LONGEST)}…` : named;
  const values = { news: translate(NEWS[item.kind]), about };
  if (!item.at) return translateFormat("{news}：{about}", values);
  const time = timeLabel(Date.parse(item.at), now);
  return translateFormat(item.due ? "{news}：{about}，{time} 前" : "{news}：{about}，{time}", { ...values, time });
}
