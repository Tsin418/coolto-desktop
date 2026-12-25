import type { ShownRequest } from "../../../shared/types.js";
import { plainPageTitle } from "../../../../browser/plain-page-title.js";
import { localeCode, translate, translateFormat } from "../i18n/locale.js";

/**
 * The app's own requests are long because the model needs them whole. The chat shows a short
 * line instead and is named after the job; both are remembered here until the text is sent.
 */
const labels = new Map<string, ShownRequest>();
const KEPT = 30;

const plain = (value: string | null | undefined): string => plainPageTitle(value ?? "").trim();

export interface RequestLabel {
  /** The line in the chat, with `{what}` for the job or file. None keeps the text as sent. */
  line?: string;
  /** What is being done, as the last part of the chat's name. */
  doing: string;
  company?: string | null | undefined;
  role?: string | null | undefined;
  /** What `{what}` stands for when it is not the job: a file name or a page title, shown as it is. */
  what?: string | undefined;
}

/** `公司 · 岗位 · 在做什么`; without a job, what is being done and when. */
export function chatName({ company, role, doing }: Pick<RequestLabel, "company" | "role" | "doing">, now = new Date()): string {
  const job = [plain(company), plain(role)].filter(Boolean);
  const when = new Intl.DateTimeFormat(localeCode(), {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  return (job.length ? [...job, translate(doing)] : [translate(doing), when]).join(" · ").slice(0, 80);
}

/** Returns the text unchanged, so that a request can be wrapped where it is built. */
export function labelled(text: string, label: RequestLabel): string {
  const what = label.what?.replace(/\s+/gu, " ").trim() || [plain(label.company), plain(label.role)].filter(Boolean).join(" · ");
  remember(text, {
    ...(label.line ? { text: translateFormat(label.line, { what }).slice(0, 300) } : {}),
    title: chatName(label),
  });
  return text;
}

function remember(text: string, shown: ShownRequest): void {
  labels.delete(text);
  labels.set(text, shown);
  if (labels.size > KEPT) labels.delete(labels.keys().next().value!);
}

/** Two chats with one name cannot be told apart, so the later one is numbered. */
export function keepApart(text: string, taken: readonly string[]): void {
  const shown = labels.get(text);
  if (!shown?.title || !taken.includes(shown.title)) return;
  let count = 2;
  const numbered = () => `${shown.title!.slice(0, 74)} (${count})`;
  while (taken.includes(numbered())) count += 1;
  remember(text, { ...shown, title: numbered() });
}

/** The text to send or edit again for a sent message; unchanged, it shows as the same line. */
export function wholeRequest(message: { content: string; original?: string }): string {
  const { content, original } = message;
  if (!original) return content;
  if (!labels.has(original)) remember(original, { text: content });
  return original;
}

export function shownFor(text: string): ShownRequest | undefined {
  return labels.get(text);
}

/** The host's one-time permission for a request the browser handed over, kept until it is sent. */
const tickets = new Map<string, string>();

export function keepTicket(text: string, ticket: string | undefined): void {
  if (ticket) tickets.set(text, ticket);
}

export function takeTicket(text: string): string | undefined {
  const ticket = tickets.get(text);
  tickets.delete(text);
  return ticket;
}
