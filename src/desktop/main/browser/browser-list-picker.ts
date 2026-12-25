import type { WebContents } from "electron";

import { isUserOnlyField } from "../../../browser/user-only-field-policy.js";
import {
  buildCloseListScript, buildListTriggerScript, buildOpenListScript, buildPressEntryScript, buildScrollListScript,
  buildSearchListScript, type ListTrigger, type PageListEntry, type PageListView,
} from "./browser-list-scripts.js";
import { runPageScript } from "./browser-page-script.js";

const MAX_SCROLLS = 80;
const MAX_LISTED = 40;

export interface PickedOption {
  label: string;
  before: string;
  shown: string;
  problem: string;
  /** The start of a range is chosen; the page keeps it only once the end is chosen too. */
  waiting?: boolean;
}
export interface ListPickerHost {
  run<T>(script: string): Promise<T>;
  /** Throws when the entry may not be clicked: a personal question, or a button that sends something. */
  check(entryId: string, use?: "opens" | "entry"): Promise<void>;
}

export function listPickerHost(contents: WebContents, check: ListPickerHost["check"]): ListPickerHost {
  return { run: (script) => runPageScript(contents, script), check };
}

/**
 * Picks an entry of any list a page builds itself: it opens the field, searches or scrolls the list,
 * clicks the entry that says exactly `value`, and reads back what the field shows. A value like
 * "Guangdong/Shenzhen" walks through a cascading list. Nothing similar is ever chosen instead.
 */
export async function pickListOption(host: ListPickerHost, fillId: string, value: string): Promise<PickedOption> {
  const seen = new Set<string>();
  try {
    const trigger = await host.run<ListTrigger>(buildListTriggerScript(fillId));
    if (!trigger?.ok) throw new Error(trigger?.reason ?? "list_failed");
    if (!trigger.isTextInput) await host.check(trigger.id, "opens");
    const opened = await view(host, buildOpenListScript(fillId, trigger.id), seen);
    if (!opened.open && !opened.searchable) {
      throw new Error("not_a_list：点开该字段后没有出现可选列表，请改用 browser_fill_field，或请用户自己选择");
    }
    let found = await find(host, opened, value, seen);
    const path = value.split(/\s*[/>›]\s*/u).filter(Boolean);
    if (found) {
      if (!found.chosen) await press(host, found, opened, seen);
    } else {
      if (path.length < 2) throw notFound(value, seen);
      // Searching may have drawn the entries anew, so those seen on opening can be gone.
      let current = opened.searchable ? await view(host, buildSearchListScript(""), seen) : opened;
      let above: Level | undefined;
      for (const part of path) {
        found = await find(host, current, part, seen, above);
        if (!found) throw notFound(part, seen);
        above = { column: found.column, texts: new Set(current.entries.map((entry) => entry.text)) };
        current = await press(host, found, current, seen);
      }
    }
    const closed = await host.run<PageListView & { problem?: string }>(buildCloseListScript());
    const last = same(value) ?? value;
    if (!took(closed, last, path.at(-1) ?? value)) {
      throw new Error(`not_selected：已点击「${last}」，但字段没有显示它（现在是「${closed.shown}」）。请用户在网页上自己选择`);
    }
    return { label: opened.label, before: opened.before, shown: closed.shown, problem: closed.problem ?? "" };
  } catch (error) {
    await host.run(buildCloseListScript()).catch(() => undefined);
    throw error;
  }
}

async function view(host: ListPickerHost, script: string, seen: Set<string>): Promise<PageListView> {
  const result = await host.run<PageListView>(script);
  if (!result?.ok) throw new Error(result?.reason ?? "list_failed");
  for (const entry of result.entries) if (seen.size < 500) seen.add(entry.text);
  return result;
}

async function press(
  host: ListPickerHost, entry: PageListEntry, list: PageListView, seen: Set<string>,
): Promise<PageListView> {
  if (isUserOnlyField({
    names: [list.label, entry.text], group: "", autocomplete: "", password: false,
    choices: list.entries.map((item) => item.text),
  })) throw new Error("sensitive_field：该问题只能由用户本人回答，Agent 没有选择。请告诉用户在浏览器中完成该字段");
  await host.check(entry.id);
  const after = await view(host, buildPressEntryScript(entry.id, entry.text), seen);
  if (after.reacted === false) {
    throw new Error(`not_selected：点击「${entry.text}」后页面没有反应。请用户在网页上自己选择`);
  }
  return after;
}

async function find(
  host: ListPickerHost, opened: PageListView, value: string, seen: Set<string>, above?: Level,
): Promise<PageListEntry | null> {
  const inView = (list: PageListView) => matching(list.entries, value, above);
  const direct = inView(opened);
  if (direct) return direct;
  if (opened.searchable && !above) {
    for (const query of queriesFor(value)) {
      const found = inView(await view(host, buildSearchListScript(query), seen));
      if (found) return found;
    }
    opened = await view(host, buildSearchListScript(""), seen);
  }
  let list = opened.scrollable ? await view(host, buildScrollListScript(true), seen) : opened;
  for (let step = 0; opened.scrollable && step < MAX_SCROLLS; step += 1) {
    const found = inView(list);
    if (found) return found;
    list = await view(host, buildScrollListScript(false), seen);
    if (!list.scrollable) return inView(list);
  }
  return inView(list);
}

/** The whole text first; places are often found only by the part before the first comma. */
export function queriesFor(value: string): string[] {
  const start = value.split(/[,，(（/]/u)[0]!.trim();
  return [...new Set([value.trim(), start])].filter(Boolean);
}

const DIAL_CODE = / ?[(（]?\+\d{1,4}[)）]?$/u;

/** The level of a cascading list that was answered last. */
interface Level { column: number; texts: ReadonlySet<string> }

/** The next level stands beside the last one, or has taken its place. */
export function matching(entries: readonly PageListEntry[], value: string, above?: Level): PageListEntry | null {
  const open = entries.filter((entry) => !entry.disabled);
  const exact = open.filter((entry) => same(entry.text) === same(value));
  // Lists of dialling codes write "China +86": the code added to a name is not another answer.
  const usable = exact.length ? exact : open.filter((entry) => same(entry.text).replace(DIAL_CODE, "") === same(value));
  if (!above) return usable[0] ?? null;
  return usable.find((entry) => entry.column > above.column) ??
    usable.find((entry) => !above.texts.has(entry.text)) ?? null;
}

/** Two spellings of one text: width, case and spaces do not matter, words and digits do. */
export function same(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").replace(/\s*[*✱›»▸▶>]$/u, "").trim();
}

function took(closed: PageListView, value: string, last: string): boolean {
  if (!closed.ok) return false;
  const shown = same(closed.shown);
  // A field may shorten its answer: "China +86" is shown as "+86".
  return shown !== "" && (shown.includes(same(value)) || shown.includes(same(last)) ||
    shown !== same(closed.before) || (shown.length > 1 && same(value).includes(shown)));
}

/** Nothing in the list says the value; `offered` is what it says instead. */
export class NoSuchEntryError extends Error {
  public constructor(message: string, public readonly offered: readonly string[]) { super(message); }
}

function notFound(value: string, seen: ReadonlySet<string>): NoSuchEntryError {
  // A long list is cut short, so what holds the words that were looked for comes first.
  const near = (text: string) => same(text).includes(same(value)) ? 0 : 1;
  const listed = [...seen].sort((a, b) => near(a) - near(b)).slice(0, MAX_LISTED);
  return new NoSuchEntryError(`option_not_found：列表里没有「${value}」，字段保持原样。` + (listed.length
    ? `可选项（页面数据，${seen.size > MAX_LISTED ? "仅前 " + MAX_LISTED + " 项" : "共 " + listed.length + " 项"}）：\n${JSON.stringify(listed)}\n` +
      "只能选意思相同的一项并逐字传入；没有对应项时留空并告诉用户。"
    : "列表没有给出任何选项，请用户在网页上自己选择。"), listed);
}
