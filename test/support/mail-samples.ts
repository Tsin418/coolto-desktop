import type { FakeMail } from "./fake-mail-server.js";

const word = (value: string): string => `=?UTF-8?B?${Buffer.from(value).toString("base64")}?=`;

export interface MailInput {
  uid: number; from?: string; subject: string; text?: string; html?: string; receivedAt?: string; id?: string; headers?: string[];
}

/** A mail as recruiting systems send them: encoded subject, base64 text. */
export function mail(input: MailInput): FakeMail {
  const receivedAt = input.receivedAt ?? "2026-12-23T02:00:00.000Z";
  const sent = new Date(receivedAt).toUTCString().replace("GMT", "+0000");
  const type = input.html === undefined ? "plain" : "html";
  return {
    uid: input.uid, receivedAt,
    raw: [
      `From: ${input.from ?? `${word("校招组")} <hr@acme.example>`}`, `Subject: ${word(input.subject)}`, `Date: ${sent}`,
      `Message-ID: ${input.id ?? `<${input.uid}@acme.example>`}`, ...input.headers ?? [],
      "MIME-Version: 1.0", `Content-Type: text/${type}; charset=utf-8`, "Content-Transfer-Encoding: base64", "",
      Buffer.from(input.html ?? input.text ?? "").toString("base64").replace(/.{76}/gu, "$&\r\n"), "",
    ].join("\r\n"),
  };
}

/** The bytes are GBK, and the headers are not encoded at all. */
export function gbkMail(uid: number, receivedAt = "2026-12-23T02:00:00.000Z"): FakeMail {
  const text = gbk("您好，邀请您参加一面。\r\n时间：12月30日 14:00\r\n");
  return {
    uid, receivedAt, raw: Buffer.concat([
      Buffer.from("From: "), gbk("北辰科技招聘"), Buffer.from(" <hr@beichen.example>\r\nSubject: "), gbk("面试邀请"),
      Buffer.from("\r\nDate: Wed, 23 Dec 2026 10:00:00 +0800\r\nMessage-ID: <gbk@beichen.example>\r\nContent-Type: text/plain; charset=gb2312\r\nContent-Transfer-Encoding: 8bit\r\n\r\n"), text,
    ]),
  };
}

/** An invitation whose time stands only in a calendar file, behind a large attachment. */
export function calendarMail(uid: number, attachmentBytes: number): FakeMail {
  const calendar = ["BEGIN:VCALENDAR", "METHOD:REQUEST", "BEGIN:VEVENT", "UID:abc", "SUMMARY:Acme 一面",
    "DTSTART:20261230T060000Z", "DTEND:20261230T070000Z", "LOCATION:https://meeting.example/1", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  return {
    uid, receivedAt: "2026-12-23T02:00:00.000Z", raw: [
      `From: ${word("校招组")} <hr@acme.example>`, `Subject: ${word("面试邀请 - 后端工程师")}`, "Date: Wed, 23 Dec 2026 10:00:00 +0800", "Message-ID: <cal@acme.example>",
      'Content-Type: multipart/mixed; boundary="mix"', "", "--mix", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "",
      Buffer.from("您好，邀请您参加面试，时间见日历邀请。").toString("base64"), "--mix",
      'Content-Type: application/pdf; name="jd.pdf"', 'Content-Disposition: attachment; filename="jd.pdf"', "Content-Transfer-Encoding: base64", "",
      "A".repeat(attachmentBytes), "--mix", 'Content-Type: text/calendar; charset="utf-8"; method=REQUEST; name="invite.ics"',
      'Content-Disposition: attachment; filename="invite.ics"', "Content-Transfer-Encoding: base64", "",
      Buffer.from(calendar).toString("base64").replace(/.{76}/gu, "$&\r\n"), "--mix--", "",
    ].join("\r\n"),
  };
}

let table: Map<string, number[]> | undefined;
/** Node only decodes GBK, so the table is read backwards. */
export function gbk(text: string): Buffer {
  if (!table) {
    table = new Map();
    const decoder = new TextDecoder("gbk");
    for (let high = 0x81; high <= 0xfe; high += 1) for (let low = 0x40; low <= 0xfe; low += 1) {
      const char = decoder.decode(Uint8Array.of(high, low));
      if (char.length === 1 && !table.has(char)) table.set(char, [high, low]);
    }
  }
  return Buffer.from([...text].flatMap((char) => char.charCodeAt(0) < 128 ? [char.charCodeAt(0)] : table!.get(char) ?? [63]));
}
