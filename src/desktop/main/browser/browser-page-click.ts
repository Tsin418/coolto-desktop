import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import { browserSitePolicyForOrigin } from "../../../browser/site-policy-registry.js";
import type { PageHeldBack } from "../../../browser/types.js";
import { applicationEntryUrl } from "./browser-application-entry.js";
import type { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { evaluateClickTarget, type ClickTargetHint } from "./browser-click-guards.js";
import { performPageClick, readClickTargetHint } from "./browser-press-writer.js";
import { sendGuardOf } from "./browser-send-guard.js";
import { actOnWhatWasSeen } from "./browser-write-result.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import { answeredByUser, heldNote, LeftAnswerError, leftAnswerNote, leftNote, refusesOnlyItsType, type LeftForUser } from "./browser-left-notes.js";
import { whereItLeads } from "./browser-next-step.js";
import { plainWords, readableHint, shownBy } from "./browser-click-words.js";
import { hidesFromOthers } from "./browser-commit-words.js";
import { asksFacts, choosingSends, setsState } from "./browser-safe-answers.js";
import type { ActiveTabContext, ActiveTabResolver, LeftButton, WriteAccessLifecycle } from "./browser-page-operator-ports.js";
import { safeClick, whyNotChoose, whyNotEntry, type SafeClick, type SafeKind } from "./browser-safe-clicks.js";
import { asksFor } from "./browser-safe-words.js";
import type { SendGuardMode } from "./browser-send-guard-script.js";

export interface PageClickOutcome {
  /** Tabs the page opened in the background. */
  openedTabIds: string[];
  /** The link was opened as an address in this tab; nothing was pressed. */
  openedUrl?: string;
  /** The page wanted to send the application after the click and was held back. */
  stopped?: boolean;
  /** The page wanted to leave or to open something, which nobody asked for. */
  held?: PageHeldBack;
  left?: string;
}

/** What an answer is pressed for. `opens`: the field whose list is picked from. `entry`: what that list or calendar shows. */
export type AnswerUse = "tick" | "untick" | "opens" | "entry";
type Allowed = { kind: SafeKind | "mail"; to?: string | undefined };

/** What the page may do right after a press. A link may only go where it says. */
const MODES: Record<Allowed["kind"], SendGuardMode> = {
  answer: "answer", look: "look", undo: "look", file: "look", link: "look", "go-on": "click", mail: "click",
};

/** Presses one element for the Agent, or opens the link that leads to the application form. */
export class BrowserPageClick {
  /** What was pressed last, when it opens something to choose from. */
  #opener: { tabId: string; fillId: string } | null = null;

  public constructor(
    private readonly tabs: ActiveTabResolver,
    private readonly choices: BrowserChoiceWatcher,
    private readonly fillLog: BrowserFillLog,
    private readonly lifecycle: Pick<WriteAccessLifecycle, "onNextLeft" | "onLeftToUser"> & {
      questionOf?(fillId: string): string;
      /** The user has answered this question already. */
      isAnswered?(ctx: ActiveTabContext, fillId: string): boolean;
    } = {},
  ) {}

  /**
   * For an answer, such as an entry of a list. What opens another page is none, and would lose what is filled in.
   * `label`: the name of the field whose list it is, which is what gets framed: an entry is gone with its list.
   */
  public async assertAllowed(ctx: ActiveTabContext, fillId: string, use: AnswerUse = "entry", label = ""): Promise<string | undefined> {
    const hint = await this.#hintOf(ctx, fillId);
    this.#refuse(hint, ctx, fillId);
    const hides = use === "untick" ? hidesFromOthers(shownBy(readableHint(hint))) : "";
    if (hides) throw this.#left(hint, ctx, fillId, `取消「${hides.slice(0, 40)}」会让别人看到用户的资料，要由用户自己决定`, true);
    if ([hint, ...hint.reaches ?? []].some(({ leaves }) => leaves)) {
      throw new Error("leaves_page：这一项是打开另一个网页的链接，不是答案，没有点；点了会丢掉已经填好的内容");
    }
    const isMail = ctx.origin && browserSitePolicyForOrigin(ctx.origin);
    const why = use === "entry" && !isMail ? whyNotEntry(hint, label) : "";
    if (why) throw new LeftAnswerError(why);
    if (use !== "entry") {
      const judged = this.#judge(hint, ctx);
      if ("why" in judged) throw use === "opens" ? new LeftAnswerError(judged.why) : this.#left(hint, ctx, fillId, judged.why, true);
      // "Next" is a known button, and no question that waits for the user.
      if (judged.kind !== "answer" && judged.kind !== "mail") throw new Error("not_an_answer：这不是要回答的一项，没有点。确实要点它时改用 browser_click_element");
    }
    return hint.seen;
  }

  /** Choosing in this field may be all it takes to send what is chosen. */
  public async assertChoosesOnly(ctx: ActiveTabContext, fillId: string, label: string): Promise<void> {
    if (!choosingSends(label, false) && !setsState(label) && asksFacts(label) || ctx.origin && browserSitePolicyForOrigin(ctx.origin)) return;
    const why = whyNotChoose(await this.#hintOf(ctx, fillId), label);
    if (why) throw new LeftAnswerError(why);
  }

  /** The question of this field is the user's: it is framed on the page, like a button that is left to them. */
  public async leaveField(ctx: ActiveTabContext, fillId: string, label: string, why: string): Promise<Error> {
    const hint = await readClickTargetHint(ctx.webContents, fillId).catch(() => null);
    return this.#leftAnswer(ctx, { fillId, text: label, place: hint?.place }, why);
  }

  public async click(ctx: ActiveTabContext, fillId: string): Promise<PageClickOutcome> {
    if (this.lifecycle.isAnswered?.(ctx, fillId)) throw answeredByUser();
    const hint = await this.#hintOf(ctx, fillId);
    const entry = this.fillLog.list(ctx.tabId).length === 0 ? applicationEntryUrl(hint, ctx.origin, () => ctx.webContents.getURL()) : null;
    if (entry && this.tabs.navigate) {
      this.tabs.navigate(entry);
      return { openedTabIds: [], openedUrl: entry };
    }
    this.#refuse(hint, ctx, fillId);
    const { kind, to } = this.#allow(hint, ctx, fillId);
    const before = new Set(this.tabs.openTabIds?.() ?? []);
    const guard = sendGuardOf(ctx.webContents);
    const mode = MODES[kind];
    await guard.arm(mode, to);
    const look = async () => {
      const now = await this.#hintOf(ctx, fillId);
      this.#refuse(now, ctx, fillId);
      const next = this.#allow(now, ctx, fillId);
      await guard.arm(MODES[next.kind], next.to);
      return now;
    };
    const picked = await this.choices.around(ctx.webContents, ctx.tabId, fillId,
      () => actOnWhatWasSeen(hint, look, ({ seen }) => performPageClick(ctx.webContents, fillId, seen)));
    if (hint.evidence?.part === "field" || kind === "look" && shownBy(readableHint(hint)).some(asksFor)) this.#opener = { tabId: ctx.tabId, fillId };
    else if (kind !== "answer") this.#opener = null;
    if (kind === "go-on") await nextPageShown(ctx.webContents);
    else if (mode !== "click") await delay(ANSWERS_MS);
    if (picked) this.fillLog.record(picked.fillId, picked.meta, ctx.tabId, urlOf(ctx.webContents));
    const [stopped, held] = [await guard.takeStopped(), await guard.takeHeld()];
    const button = held && !stopped ? this.#leave(hint, ctx, fillId) : undefined;
    return {
      openedTabIds: (this.tabs.openTabIds?.() ?? []).filter((id) => !before.has(id)), ...(stopped ? { stopped: true } : {}),
      ...(held && button ? { held, left: heldNote(held, button) } : {}),
    };
  }

  async #hintOf(ctx: ActiveTabContext, fillId: string): Promise<ClickTargetHint> {
    const url = urlOf(ctx.webContents);
    const hint = await readClickTargetHint(ctx.webContents, fillId, this.fillLog.writtenHere(ctx.tabId, url), this.#fieldOf(ctx.tabId));
    if (!hint) throw new Error("目标元素不存在（element_not_found）");
    return hint.around ? { ...hint, around: { ...hint.around, afterForm: this.fillLog.writtenOnSite(ctx.tabId, url) } } : hint;
  }

  /** What is known to send, bind or lose something is never pressed. */
  #refuse(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string): void {
    const guard = evaluateClickTarget(hint, ctx.origin);
    if (guard.allow) return;
    // "Add" that the page forgot to tell from a submit button: known, and still the user's.
    if (refusesOnlyItsType(hint, ctx.origin)) {
      throw this.#left(hint, ctx, fillId, "网页把它做成了提交按钮，点了会连表单一起送出");
    }
    // Answers that still wait for a review come first; after it the form guide asks for this click.
    if (this.fillLog.list(ctx.tabId).length === 0 && whereItLeads(hint) !== "elsewhere") this.lifecycle.onNextLeft?.();
    throw new Error(guard.reason ?? "该按钮疑似提交/发送控件，Agent 禁止点击；请让用户手动完成提交");
  }

  /** Only what is recognised is pressed. Mail sites have a list of their own for that. */
  #judge(hint: ClickTargetHint, ctx: ActiveTabContext): Allowed | { why: string } {
    if (ctx.origin && browserSitePolicyForOrigin(ctx.origin)) return { kind: "mail" };
    const safe: SafeClick = safeClick(hint);
    return safe.kind ? safe : { why: safe.why };
  }

  #allow(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string): Allowed {
    const judged = this.#judge(hint, ctx);
    if ("why" in judged) throw this.#left(hint, ctx, fillId, judged.why);
    return judged;
  }

  #leave(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string): LeftForUser {
    const button = { fillId, text: shownBy(readableHint(hint))[0]?.slice(0, 60) ?? "", place: hint.place };
    return { ...button, marked: this.lifecycle.onLeftToUser?.(ctx, button) ?? false };
  }

  /** Leaves it to the user. Of a question any answer will do, so the question is left and not this one answer. */
  #left(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string, why: string, isAnswer = false): Error {
    const { part = "", asked = "" } = hint.evidence ?? {};
    if (!isAnswer && !["choice", "answer", "entry"].includes(part)) return new Error(leftNote({ ...this.#leave(hint, ctx, fillId), why }));
    const field = part === "entry" ? this.#fieldOf(ctx.tabId) ?? fillId : fillId;
    const text = this.lifecycle.questionOf?.(fillId) || onceIn(asked) || shownBy(readableHint({ ...hint, value: "" }))[0] || "";
    // The reason names the question with everything that was read about it.
    return this.#leftAnswer(ctx, { fillId: field, text, place: hint.place }, asked ? why.replace(plainWords(asked).slice(0, 60), text) : why);
  }

  #leftAnswer(ctx: ActiveTabContext, { text, ...field }: LeftButton, why: string): Error {
    if (this.lifecycle.isAnswered?.(ctx, field.fillId)) return answeredByUser();
    const question = { ...field, text: text.replace(/\s+/gu, " ").trim().slice(0, 60), answers: true };
    const marked = this.lifecycle.onLeftToUser?.(ctx, question) ?? false;
    return new LeftAnswerError(why, leftAnswerNote({ ...question, marked, why }), true);
  }

  /** The field whose list is open. */
  #fieldOf(tabId: string): string | null {
    return this.choices.openField?.(tabId) ?? (this.#opener?.tabId === tabId ? this.#opener.fillId : null);
  }
}

/** The name of a question is often read in two ways that say the same. */
const onceIn = (asked: string): string => asked.replace(/\s+/gu, " ").trim().replace(/^(.+?)(?: \1)+$/u, "$1");

/** A page reacts to a press a moment later. */
const ANSWERS_MS = 100;
const STARTS_LOADING_MS = 200;
const LOADS_MS = 8_000;

/** The next page loads a moment after the click. Read too early, the old one would be filled in again. */
async function nextPageShown(contents: WebContents): Promise<void> {
  await delay(STARTS_LOADING_MS);
  const until = Date.now() + LOADS_MS;
  while (Date.now() < until && !contents.isDestroyed() && contents.isLoadingMainFrame?.()) await delay(50);
}

export function urlOf(contents: WebContents): string {
  try { return contents.getURL(); } catch { return ""; }
}
