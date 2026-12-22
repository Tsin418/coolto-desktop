import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import type { ConversationSearchHit } from "../shared/types.js";
import { conversationDetail, type StoredConversation } from "./conversation-record.js";

/** Characters shown before the word that was found, and in all. */
const BEFORE = 12;
const SNIPPET = 80;

interface SearchableConversation {
  id: string;
  updatedAt: string;
  title: string;
  /** What the user can read in the chat, message by message, and its files. */
  texts: string[];
  /** All of it in lower case, to look for words in. */
  haystack: string;
}

/**
 * Finds conversations by title and by what was said in them. Files are read when they are first
 * searched and again only after they changed, so typing on does not decrypt everything each time.
 */
export class ConversationSearch {
  readonly #read = new Map<string, { stamp: string; conversation: SearchableConversation }>();

  public async run(
    directory: string,
    query: string,
    read: (path: string) => Promise<StoredConversation | undefined>,
  ): Promise<ConversationSearchHit[]> {
    const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
    if (words.length === 0) return [];
    const filenames = (await readdir(directory).catch(() => [])).filter((name) => name.endsWith(".coolto"));
    for (const known of this.#read.keys()) if (!filenames.includes(known)) this.#read.delete(known);
    const conversations = await Promise.all(filenames.map((name) => this.#conversation(directory, name, read)));
    return conversations
      .filter((item): item is SearchableConversation =>
        item !== undefined && words.every((word) => item.haystack.includes(word)))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((item) => {
        const snippet = snippetOf(item, words);
        return { id: item.id, ...(snippet ? { snippet } : {}) };
      });
  }

  public forget(): void {
    this.#read.clear();
  }

  async #conversation(
    directory: string,
    name: string,
    read: (path: string) => Promise<StoredConversation | undefined>,
  ): Promise<SearchableConversation | undefined> {
    const path = join(directory, name);
    const file = await stat(path).catch(() => undefined);
    if (!file) return undefined;
    const stamp = `${file.mtimeMs}/${file.size}/${file.ino}`;
    const known = this.#read.get(name);
    if (known?.stamp === stamp) return known.conversation;
    const record = await read(path);
    // Not remembered: a file that a virus scanner holds now can be read at the next search.
    if (!record) { this.#read.delete(name); return undefined; }
    const conversation = searchable(record);
    this.#read.set(name, { stamp, conversation });
    return conversation;
  }
}

function searchable(record: StoredConversation): SearchableConversation {
  const { id, updatedAt, title, messages } = conversationDetail(record);
  const texts = messages.flatMap((message) =>
    [readable(message.content), ...(message.attachments ?? []).map((file) => file.filename)]);
  return { id, updatedAt, title, texts, haystack: [title, ...texts].join("\n").toLowerCase() };
}

/** Without the marks of Markdown, which the chat does not show either. */
function readable(content: string): string {
  return content.replace(/\]\([^)\s]*\)/gu, "").replace(/[*`#>|[]+/gu, " ").replace(/\s+/gu, " ").trim();
}

/** The place the first word was found that the title does not show already. */
function snippetOf(item: SearchableConversation, words: string[]): string | undefined {
  const title = item.title.toLowerCase();
  const word = words.find((candidate) => !title.includes(candidate));
  if (word === undefined) return undefined;
  const text = item.texts.find((candidate) => candidate.toLowerCase().includes(word));
  if (text === undefined) return undefined;
  const start = Math.max(0, text.toLowerCase().indexOf(word) - BEFORE);
  const cut = text.slice(start, start + SNIPPET).trim();
  return `${start > 0 ? "…" : ""}${cut}${start + SNIPPET < text.length ? "…" : ""}`;
}
