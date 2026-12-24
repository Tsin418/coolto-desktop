import type { BrowserPageHandoffView } from "../../../shared/types.js";
import { postingParams } from "../../../../browser/posting-params.js";
import { chatName } from "./request-label.js";

export interface FillChats {
  list(): ReadonlyArray<{ id: string; title: string }>;
  currentId(): string | undefined;
  /** The open chat holds no message yet. */
  isEmpty(): boolean;
  open(id: string): Promise<unknown>;
  /** Takes an empty chat that is there already, if one is. */
  create(): Promise<unknown>;
}

/** `unknown`: the next page of a form whose chat is not known; the open chat was left as it is. */
export type FillChatOpened = "opened" | "unknown" | "failed";

const chatOfForm = new Map<string, string>();
const formOfChat = new Map<string, string>();
/** Two forms can be open at once: the next page of each goes on in its own chat. */
const chatOfTab = new Map<string, string>();

/** One application: the saved job, else the address with whatever names the job in it. */
function formOf({ job, url }: BrowserPageHandoffView): string {
  return job?.jdId ? `job ${job.jdId}` : [url.split(/[?#]/u)[0], ...[...postingParams(url)].flat()].join(" ");
}

/** Each application form has its own chat, named after the job; the same form takes it up again. */
export async function openFillChat(chats: FillChats, page: BrowserPageHandoffView): Promise<FillChatOpened> {
  const form = formOf(page);
  const listed = (id: string | undefined) => (id && chats.list().some((chat) => chat.id === id) ? id : undefined);
  const known = (page.intent === "fill_form" ? undefined : listed(chatOfTab.get(page.tabId ?? ""))) ?? listed(chatOfForm.get(form));
  const name = page.job && chatName({ ...page.job, role: page.job.title, doing: "填申请表" });
  // Another saved job can have the same name; its chat is about that one.
  const taken = (chat: string) => { const other = formOfChat.get(chat); return other !== form && other?.startsWith("job ") === true; };
  const named = () => name && chats.list().find((chat) => chat.title === name && !taken(chat.id))?.id;
  const id = known ?? (page.intent === "fill_form" ? named() : undefined);
  if (id) {
    // It may have been deleted a moment ago; then the form starts in a new one.
    const opened = id === chats.currentId() || await chats.open(id).catch(() => false);
    if (opened !== false && chats.currentId() === id) return remember(id, form, page.tabId);
  }
  if (page.intent !== "fill_form") return id ? "failed" : "unknown";
  const created = await chats.create().catch(() => false);
  const current = chats.currentId();
  // Nothing is written into a chat about something else.
  if (created === false || !current || !chats.isEmpty()) return "failed";
  return remember(current, form, page.tabId);
}

function remember(id: string, form: string, tabId: string | undefined): FillChatOpened {
  chatOfForm.set(form, id);
  formOfChat.set(id, form);
  if (tabId) chatOfTab.set(tabId, id);
  return "opened";
}
