import { canBeSent } from "../imap/imap-commands.js";
import type { ImapAccount } from "../imap/imap-session.js";

export type MailServiceId = "qq" | "netease163" | "netease126" | "sina" | "exmail" | "aliyun" | "gmail" | "icloud" | "other";

interface MailService {
  id: MailServiceId;
  /** Ends of the addresses that belong to it. A company's own domain tells nothing. */
  domains: readonly string[];
  /** Null for "other": the user gives the server. */
  host: ((address: string) => string) | null;
  /** How many characters the code of the service has; a password seldom has as many. */
  codeLength: number | null;
}

/** Servers as the help pages of the services name them. */
export const MAIL_SERVICES: readonly MailService[] = [
  { id: "qq", domains: ["qq.com", "foxmail.com", "vip.qq.com"], host: () => "imap.qq.com", codeLength: 16 },
  {
    id: "netease163", domains: ["163.com", "yeah.net"], codeLength: 16,
    host: (address) => domainOf(address) === "yeah.net" ? "imap.yeah.net" : "imap.163.com",
  },
  { id: "netease126", domains: ["126.com"], host: () => "imap.126.com", codeLength: 16 },
  {
    id: "sina", domains: ["sina.com", "sina.cn", "vip.sina.com", "vip.sina.cn"], codeLength: 16,
    host: (address) => domainOf(address).startsWith("vip.") ? "imap.vip.sina.com" : domainOf(address) === "sina.cn" ? "imap.sina.cn" : "imap.sina.com",
  },
  { id: "exmail", domains: [], host: () => "imap.exmail.qq.com", codeLength: 16 },
  { id: "aliyun", domains: ["aliyun.com"], host: (address) => domainOf(address) === "aliyun.com" ? "imap.aliyun.com" : "imap.qiye.aliyun.com", codeLength: 16 },
  { id: "gmail", domains: ["gmail.com", "googlemail.com"], host: () => "imap.gmail.com", codeLength: 16 },
  { id: "icloud", domains: ["icloud.com", "me.com", "mac.com"], host: () => "imap.mail.me.com", codeLength: 19 },
  { id: "other", domains: [], host: null, codeLength: null },
];

/** Microsoft ended the sign-in with a password for these in 2024. */
const OUTLOOK_HOST = /(?:^|\.)(?:outlook|office365|office|hotmail|live)\.com$/u;
const OUTLOOK = /^(?:outlook|hotmail|live|msn|passport)\.(?:[a-z]{2,3}|com?\.[a-z]{2})$/u;

export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).trim().toLowerCase();
}

export function isOutlookAddress(address: string): boolean {
  return address.includes("@") && OUTLOOK.test(domainOf(address));
}

/** The service an address belongs to, when its end tells. */
export function serviceOfAddress(address: string): MailServiceId | null {
  if (!address.includes("@")) return null;
  const domain = domainOf(address);
  return MAIL_SERVICES.find((item) => item.domains.includes(domain))?.id ?? null;
}

export interface MailboxInput { service: MailServiceId; address: string; code: string; host?: string }
export interface MailboxAccount { service: MailServiceId; address: string; host: string; code: string }
export type MailboxInputProblem = "address" | "outlook" | "code" | "host";

const ADDRESS = /^[^\s@"<>()[\]\\,;:]{1,64}@[a-z\d](?:[a-z\d.-]{0,250}[a-z\d])?\.[a-z][a-z\d-]{1,62}$/iu;
/** A name of a server on the internet: no bare number and no name of the own network. */
const HOST = /^(?=.{4,253}$)(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,61}[a-z\d]$/iu;
const OWN_NETWORK = /\.(?:local|localhost|internal|lan|home|corp|test|example|invalid|arpa)$/iu;

/** The account to sign in with, or the field that cannot be right. */
export function mailboxAccount(input: MailboxInput): MailboxAccount | { problem: MailboxInputProblem } {
  const service = MAIL_SERVICES.find((item) => item.id === input.service);
  const address = input.address.trim();
  if (!ADDRESS.test(address) || !canBeSent(address)) return { problem: "address" };
  if (isOutlookAddress(address)) return { problem: "outlook" };
  // Services show their code in groups; the spaces between them are not part of it.
  const code = input.service === "other" ? input.code.trim() : input.code.replace(/\s+/gu, "");
  if (!canBeSent(code)) return { problem: "code" };
  const host = service?.host?.(address) ?? input.host?.trim().toLowerCase() ?? "";
  if (OUTLOOK_HOST.test(host)) return { problem: "outlook" };
  if (!service || !HOST.test(host) || OWN_NETWORK.test(host)) return { problem: "host" };
  return { service: service.id, address, host, code };
}

/** iCloud wants the part before the @, every other service the whole address. */
export function signIn({ service, address, host, code }: MailboxAccount): ImapAccount {
  return { host, code, user: service === "icloud" ? address.slice(0, address.lastIndexOf("@")) : address };
}

/** Whether a refused code has another length than those the service gives out. */
export function looksLikePassword(service: MailServiceId, code: string): boolean {
  const { codeLength } = MAIL_SERVICES.find((item) => item.id === service) ?? { codeLength: null };
  return codeLength !== null && code.replace(/\s+/gu, "").length !== codeLength;
}
