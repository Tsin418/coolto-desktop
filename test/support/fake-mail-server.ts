import type { AddressInfo } from "node:net";
import { connect, createServer, type TLSSocket } from "node:tls";

import type { OpenMailSocket } from "../../src/inbox-signals/imap/imap-socket.js";
import { testCertificate } from "./test-certificate.js";

export interface FakeMail { uid: number; raw: string | Buffer; receivedAt: string }
export type MailServerStyle = "qq" | "netease" | "aliyun" | "gmail";

/** What the real servers answered to `CAPABILITY` in December 2026, without a sign-in. */
const STYLES: Record<MailServerStyle, { greeting: string; capabilities: string; refused: string }> = {
  qq: {
    greeting: "* OK [CAPABILITY IMAP4 IMAP4rev1 ID AUTH=PLAIN AUTH=LOGIN AUTH=XOAUTH2 NAMESPACE] QQMail XMIMAP4Server ready",
    capabilities: "IMAP4 IMAP4rev1 ID AUTH=PLAIN AUTH=LOGIN AUTH=XOAUTH2 NAMESPACE",
    refused: "NO Login fail. Account is abnormal, service is not open, password is incorrect, login frequency limited, or system is busy. More information at https://service.mail.qq.com/detail/0/1010",
  },
  netease: {
    greeting: "* OK Coremail System IMap Server Ready(163com[test])",
    capabilities: "IMAP4rev1 XLIST SPECIAL-USE ID LITERAL+ STARTTLS UIDPLUS X-CM-EXT-1 SASL-IR AUTH=XOAUTH2",
    refused: "NO LOGIN Login error or password error",
  },
  aliyun: {
    greeting: "* OK AliYun IMAP Server Ready", capabilities: "IMAP4rev1 IDLE XLIST UIDPLUS ID SASL-IR",
    refused: "NO LOGIN failed",
  },
  gmail: {
    greeting: "* OK Gimap ready for requests from 127.0.0.1 test",
    capabilities: "IMAP4rev1 UNSELECT IDLE NAMESPACE QUOTA ID XLIST CHILDREN X-GM-EXT-1 UIDPLUS AUTH=PLAIN SASL-IR",
    refused: "NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)",
  },
};

export interface FakeMailServerOptions {
  style?: MailServerStyle;
  user?: string;
  code?: string;
  mails?: FakeMail[];
  validity?: number;
  /** Sends every answer in pieces of this many bytes. */
  pieces?: number;
  /** Answers in the place of the server; `undefined` lets it answer itself, `null` says nothing at all. */
  answer?: (command: string, tag: string, socket: TLSSocket) => string | Buffer | null | undefined;
  /** The name in the certificate; the client always asks for `localhost`. */
  name?: string;
}

/** A mail server on this computer. It notes every command, and refuses what a read-only client never sends. */
export async function fakeMailServer(options: FakeMailServerOptions = {}) {
  const { key, cert } = testCertificate(options.name ?? "localhost");
  const state = {
    commands: [] as string[], visits: 0, open: 0,
    user: options.user ?? "me@example.com", code: options.code ?? "abcdefghijklmnop",
    mails: options.mails ?? [], validity: options.validity ?? 1_700_000_000,
    style: options.style ?? "qq" as MailServerStyle, answer: options.answer, pieces: options.pieces,
  };
  const server = createServer({ key, cert }, (socket) => {
    state.visits += 1; state.open += 1;
    socket.on("close", () => { state.open -= 1; });
    socket.on("error", () => undefined);
    let waiting = Promise.resolve();
    const send = (data: string | Buffer): void => {
      waiting = waiting.then(async () => {
        const bytes = typeof data === "string" ? Buffer.from(data, "latin1") : data;
        for (let at = 0; at < bytes.length && !socket.destroyed; at += state.pieces ?? bytes.length) {
          socket.write(bytes.subarray(at, at + (state.pieces ?? bytes.length)));
          if (state.pieces) await new Promise((resolve) => setImmediate(resolve));
        }
      });
    };
    const hello = state.answer?.("(connect)", "*", socket);
    if (hello !== null) send(hello ?? `${STYLES[state.style].greeting}\r\n`);
    const session = { named: false, signedIn: false };
    let left = "";
    socket.on("data", (chunk: Buffer) => {
      left += chunk.toString("latin1");
      for (let end = left.indexOf("\r\n"); end >= 0; end = left.indexOf("\r\n")) {
        const line = left.slice(0, end);
        left = left.slice(end + 2);
        const [, tag = "", command = ""] = /^(\S+) (.*)$/u.exec(line) ?? [];
        state.commands.push(command);
        const own = state.answer?.(command, tag, socket);
        if (own === null) continue;
        send(own ?? reply(command, tag, state, session));
        if (command === "LOGOUT") void waiting.then(() => socket.end());
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  /** Trusts the certificate of this server, and nothing else. */
  const openSocket: OpenMailSocket = () => connect({ host: "127.0.0.1", port, servername: "localhost", ca: [cert] });
  return Object.assign(state, {
    port, cert, openSocket,
    close: () => new Promise<void>((resolve) => { server.close(() => resolve()); }),
  });
}

function reply(
  command: string, tag: string,
  state: { style: MailServerStyle; user: string; code: string; mails: FakeMail[]; validity: number },
  session: { named: boolean; signedIn: boolean },
): string | Buffer {
  const style = STYLES[state.style];
  const ok = (lines: string[] = [], text = "completed"): string => [...lines, `${tag} OK ${text}`].map((line) => `${line}\r\n`).join("");
  if (command === "CAPABILITY") return ok([`* CAPABILITY ${style.capabilities}`]);
  if (command.startsWith("ID ")) { session.named = true; return ok(['* ID ("name" "Test")']); }
  if (command === "LOGOUT") return ok(["* BYE bye"]);
  if (command.startsWith("LOGIN ")) {
    const [user, code] = [...command.matchAll(/"((?:[^"\\]|\\.)*)"/gu)].map((match) => match[1]!.replace(/\\(.)/gu, "$1"));
    session.signedIn = user?.toLowerCase() === state.user && code === state.code;
    return session.signedIn ? ok([], "Success login ok") : `${tag} ${style.refused}\r\n`;
  }
  if (!session.signedIn) return `${tag} BAD sign in first\r\n`;
  if (command === "EXAMINE INBOX") {
    if (state.style === "netease" && !session.named) return `${tag} NO EXAMINE Unsafe Login. Please contact kefu@188.com for help\r\n`;
    const next = Math.max(0, ...state.mails.map((mail) => mail.uid)) + 1;
    return ok([`* ${state.mails.length} EXISTS`, "* 0 RECENT", `* OK [UIDVALIDITY ${state.validity}] UIDs valid`,
      `* OK [UIDNEXT ${next}] next`, "* FLAGS (\\Answered \\Seen \\Deleted \\Draft \\Flagged)"], "[READ-ONLY] EXAMINE completed");
  }
  if (command.startsWith("UID SEARCH ")) {
    const since = /SINCE (\S+)$/u.exec(command)?.[1];
    const from = Number(/UID (\d+):\*$/u.exec(command)?.[1] ?? 0);
    const highest = Math.max(0, ...state.mails.map((mail) => mail.uid));
    const found = state.mails.filter((mail) => since ? Date.parse(mail.receivedAt) >= Date.parse(`${since} UTC`)
      : mail.uid >= Math.min(from, highest)).map((mail) => mail.uid);
    return ok([`* SEARCH${found.map((uid) => ` ${uid}`).join("")}`]);
  }
  const fetch = /^UID FETCH ([\d,]+) \((.*)\)$/u.exec(command);
  if (fetch) {
    const uids = new Set(fetch[1]!.split(",").map(Number));
    return Buffer.concat([...state.mails.entries()].filter(([, mail]) => uids.has(mail.uid))
      .map(([index, mail]) => fetched(index + 1, mail, fetch[2]!)).concat(Buffer.from(ok())));
  }
  return `${tag} BAD this server is read-only\r\n`;
}

function fetched(number: number, mail: FakeMail, items: string): Buffer {
  const raw = typeof mail.raw === "string" ? Buffer.from(mail.raw, "utf8") : mail.raw;
  const text = raw.toString("latin1");
  const values: (string | Buffer)[] = [`UID ${mail.uid}`];
  if (items.includes("INTERNALDATE")) {
    const [, day, month, year, time] = new Date(mail.receivedAt).toUTCString().split(" ");
    values.push(` INTERNALDATE "${day}-${month}-${year} ${time} +0000"`);
  }
  if (items.includes("RFC822.SIZE")) values.push(` RFC822.SIZE ${raw.length}`);
  if (items.includes("BODYSTRUCTURE")) values.push(` BODYSTRUCTURE ${structure(text)}`);
  const literal = (name: string, data: string): void => { values.push(` ${name} {${data.length}}\r\n`, Buffer.from(data, "latin1")); };
  const fields = /BODY\.PEEK\[HEADER\.FIELDS \(([^)]*)\)\]/u.exec(items);
  if (fields) {
    const wanted = new Set(fields[1]!.toLowerCase().split(" "));
    const lines = headerOf(text).split(/\r?\n(?![ \t])/u).filter((line) => wanted.has(line.split(":")[0]!.toLowerCase()));
    literal(`BODY[HEADER.FIELDS (${fields[1]})]`, `${lines.map((line) => `${line}\r\n`).join("")}\r\n`);
  }
  const body = /BODY\.PEEK\[([\d.]*)\]<0\.(\d+)>/u.exec(items);
  if (body) literal(`BODY[${body[1]}]<0>`, partOf(text, body[1]!).slice(0, Number(body[2])));
  return Buffer.concat([`* ${number} FETCH (`, ...values, ")\r\n"].map((item) => typeof item === "string" ? Buffer.from(item, "latin1") : item));
}

const headerOf = (raw: string): string => raw.split(/\r?\n\r?\n/u, 1)[0]!;
const bodyOf = (raw: string): string => raw.slice(headerOf(raw).length).replace(/^\r?\n\r?\n/u, "");
const field = (raw: string, name: string): string =>
  new RegExp(`^${name}:\\s*(.*(?:\\r?\\n[ \\t].*)*)`, "imu").exec(headerOf(raw))?.[1]?.replace(/\s+/gu, " ") ?? "";

function children(raw: string): string[] {
  const boundary = /boundary="?([^";]+)/iu.exec(field(raw, "Content-Type"))?.[1];
  return boundary ? bodyOf(raw).split(new RegExp(`\\r?\\n?--${boundary.replace(/[^\w]/gu, "\\$&")}(?:--)?[ \\t]*\\r?\\n?`, "u")).slice(1, -1) : [];
}

function partOf(raw: string, path: string): string {
  if (!path) return raw;
  const part = path.split(".").reduce((value, step) => children(value)[Number(step) - 1] ?? value, raw);
  return bodyOf(part);
}

function structure(raw: string): string {
  const [type = "text", subtype = "plain"] = (/^[^;\s]+/u.exec(field(raw, "Content-Type"))?.[0] ?? "text/plain").split("/");
  if (type.toLowerCase() === "multipart") return `(${children(raw).map(structure).join("")} "${subtype}" ("BOUNDARY" "x") NIL NIL)`;
  const parameter = (name: string, source: string): string | undefined => new RegExp(`${name}="?([^";]+)`, "iu").exec(source)?.[1];
  const list = (entries: [string, string | undefined][]): string => {
    const given = entries.filter(([, value]) => value);
    return given.length ? `(${given.map(([name, value]) => `"${name}" "${value}"`).join(" ")})` : "NIL";
  };
  const kind = field(raw, "Content-Type");
  const place = field(raw, "Content-Disposition");
  const size = bodyOf(raw).length;
  return `("${type}" "${subtype}" ${list([["CHARSET", parameter("charset", kind)], ["NAME", parameter("name", kind)]])} NIL NIL ` +
    `"${field(raw, "Content-Transfer-Encoding") || "7bit"}" ${size}${type.toLowerCase() === "text" ? ` ${size}` : ""} NIL ` +
    `${place ? `("${place.split(";")[0]}" ${list([["FILENAME", parameter("filename", place)]])})` : "NIL"} NIL)`;
}
