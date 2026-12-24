import type { BrowserPageHandoffView } from "../../../shared/types.js";
import { chatName } from "./request-label.js";

export interface FillChats {
  list(): ReadonlyArray<{ id: string; title: string }>;
  currentId(): string | undefined;
  open(id: string): Promise<unknown>;
  /** Takes an empty chat that is there already, if one is. */
  create(): Promise<unknown>;
}

const chatOfForm = new Map<string, string>();
/** Where the last form was started: its next pages belong there. */
let lastFillChat: string | undefined;

const formOf = ({ url }: BrowserPageHandoffView): string => url.split(/[?#]/u)[0]!;

/** Each application form has its own chat, named after the job; the same form takes it up again. */
export async function openFillChat(chats: FillChats, page: BrowserPageHandoffView): Promise<void> {
  const listed = (id: string | undefined) => (id && chats.list().some((chat) => chat.id === id) ? id : undefined);
  if (page.intent !== "fill_form") {
    const last = listed(lastFillChat);
    if (last && last !== chats.currentId()) await chats.open(last);
    return;
  }
  const name = page.job && chatName({ ...page.job, role: page.job.title, doing: "填申请表" });
  const known = listed(chatOfForm.get(formOf(page))) ?? (name ? chats.list().find((chat) => chat.title === name)?.id : undefined);
  if (known) await chats.open(known);
  else await chats.create();
  lastFillChat = chats.currentId();
  if (lastFillChat) chatOfForm.set(formOf(page), lastFillChat);
}
