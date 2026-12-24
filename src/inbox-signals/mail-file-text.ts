import { wallTimeOf } from "../tracker/zoned-instant.js";
import type { MailTextLanguage } from "./calendar-invite.js";
import { parseEmlPart, splitHeaders } from "./eml-message.js";
import { zonedHeaderTime } from "./gmail-message.js";
import { readGmailBody, readGmailHeaders } from "./gmail-mime-body.js";

export const MAX_MAIL_FILE_BYTES = 20 * 1024 * 1024;
const MAIL_HEADERS = new Set(["from", "subject", "date", "to", "received", "message-id", "mime-version"]);
const LABELS = {
  zh: { from: "发件人：", subject: "主题：", date: "时间：", local: "，发件人当地 " },
  en: { from: "From: ", subject: "Subject: ", date: "Date: ", local: ", sender's time " },
} as const;

/**
 * The text of an .eml file, as the user could have copied it out of a mail program: who, what,
 * when, the body and any invitation. Attached files stay out.
 */
export function mailFileText(
  bytes: Uint8Array, options: { language: MailTextLanguage; deviceZone: string },
): string {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new Error("不支持 Outlook 的 .msg 文件。请在邮件里复制正文后粘贴，或把邮件另存为 .eml");
  }
  if (bytes.byteLength > MAX_MAIL_FILE_BYTES) throw new Error("邮件文件超过 20MB，请复制正文后粘贴");
  const raw = Buffer.from(bytes).toString("latin1").replace(/^ï»¿/u, "").replace(/^From [^\n]*\n/u, "");
  const names = splitHeaders(raw).headers.filter((item) => MAIL_HEADERS.has(item.name.toLowerCase()));
  if (names.length < 2) throw new Error("这不是邮件文件。请选择 .eml 文件，或复制邮件正文后粘贴");
  const payload = parseEmlPart(raw);
  const body = readGmailBody(payload, [], options);
  if (!body) throw new Error("这封邮件里没有可以读取的文字，内容可能是图片");
  const { from, subject, date } = readGmailHeaders(payload.headers);
  return mailAsText({ from, subject, date, body }, options);
}

/** A mail written out: `date` is its header, or any other text in that form. */
export function mailAsText(
  mail: { from: string | undefined; subject: string | undefined; date: string | undefined; body: string },
  options: { language: MailTextLanguage; deviceZone: string },
): string {
  const label = LABELS[options.language];
  const time = mail.date ? zonedHeaderTime(mail.date) : null;
  return [
    ...mail.from ? [`${label.from}${oneLine(mail.from)}`] : [],
    ...mail.subject ? [`${label.subject}${oneLine(mail.subject)}`] : [],
    ...time === null ? [] : [`${label.date}${dateText(mail.date!, time, options.deviceZone, label.local)}`],
    "", mail.body,
  ].join("\n").trim();
}

/**
 * Written late in another part of the world, "tomorrow" counts from the day it was there. Many mail
 * systems stamp everything +0000, so that offset says nothing about where the sender is.
 */
function dateText(header: string, time: number, deviceZone: string, localLabel: string): string {
  const here = wallTimeOf(new Date(time).toISOString(), deviceZone).replace("T", " ");
  const offset = /([+-])(\d{2})(\d{2})(?=\s|\(|$)/u.exec(header);
  const minutes = offset ? (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "-" ? -1 : 1) : 0;
  const there = new Date(time + minutes * 60_000).toISOString().slice(0, 16).replace("T", " ");
  return `${here} (${deviceZone})${minutes !== 0 && there.slice(0, 10) !== here.slice(0, 10) ? localLabel + there : ""}`;
}

function oneLine(value: string): string {
  return value.replace(/\s+/gu, " ").trim().slice(0, 500);
}
