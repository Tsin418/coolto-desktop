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
import { heldNote, leftNote, refusesOnlyItsType } from "./browser-left-notes.js";
import { whereItLeads } from "./browser-next-step.js";
import { readableHint, shownBy } from "./browser-click-words.js";
import { hidesFromOthers } from "./browser-commit-words.js";
import { asksFacts, choosingSends, setsState } from "./browser-safe-answers.js";
import type { ActiveTabContext, ActiveTabResolver, WriteAccessLifecycle } from "./browser-page-operator-ports.js";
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
    private readonly lifecycle: Pick<WriteAccessLifecycle, "onNextLeft" | "onLeftToUser"> = {},
  ) {}

  /**
   * For an answer, such as an entry of a list. What opens another page is none, and would lose what is filled in.
   * `label`: the name of the field whose list it is.
   */
  public async assertAllowed(ctx: ActiveTabContext, fillId: string, use: AnswerUse = "entry", label = ""): Promise<string | undefined> {
    const hint = await this.#hintOf(ctx, fillId);
    this.#refuse(hint, ctx, fillId);
    const hides = use === "untick" ? hidesFromOthers(shownBy(readableHint(hint))) : "";
    if (hides) throw new Error(`取消「${hides.slice(0, 40)}」会让别人看到用户的资料，要由用户自己决定，没有取消`);
    if ([hint, ...hint.reaches ?? []].some(({ leaves }) => leaves)) {
      throw new Error("leaves_page：这一项是打开另一个网页的链接，不是答案，没有点；点了会丢掉已经填好的内容");
    }
    const isMail = ctx.origin && browserSitePolicyForOrigin(ctx.origin);
    const why = use === "entry" && !isMail ? whyNotEntry(hint, label) : "";
    if (why) throw new Error(leftNote({ ...this.#leave(hint, ctx, fillId), why }));
    if (use !== "entry") this.#allow(hint, ctx, fillId, "answer");
    return hint.seen;
  }

  /** Choosing in this field may be all it takes to send what is chosen. */
  public async assertChoosesOnly(ctx: ActiveTabContext, fillId: string, label: string): Promise<void> {
    if (!choosingSends(label, false) && !setsState(label) && asksFacts(label) || ctx.origin && browserSitePolicyForOrigin(ctx.origin)) return;
    const why = whyNotChoose(await this.#hintOf(ctx, fillId), label);
    if (why) throw new Error(`user_decides：「${label.slice(0, 60)}」${why}，没有选择；请告诉用户在网页上自己选`);
  }

  public async click(ctx: ActiveTabContext, fillId: string): Promise<PageClickOutcome> {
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
    const open = this.choices.openField?.(ctx.tabId) ?? (this.#opener?.tabId === ctx.tabId ? this.#opener.fillId : null);
    const hint = await readClickTargetHint(ctx.webContents, fillId, this.fillLog.writtenHere(ctx.tabId, url), open);
    if (!hint) throw new Error("目标元素不存在（element_not_found）");
    return hint.around ? { ...hint, around: { ...hint.around, afterForm: this.fillLog.writtenOnSite(ctx.tabId, url) } } : hint;
  }

  /** What is known to send, bind or lose something is never pressed. */
  #refuse(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string): void {
    const guard = evaluateClickTarget(hint, ctx.origin);
    if (guard.allow) return;
    // "Add" that the page forgot to tell from a submit button: known, and still the user's.
    if (refusesOnlyItsType(hint, ctx.origin)) {
      throw new Error(leftNote({ ...this.#leave(hint, ctx, fillId), why: "网页把它做成了提交按钮，点了会连表单一起送出" }));
    }
    // Answers that still wait for a review come first; after it the form guide asks for this click.
    if (this.fillLog.list(ctx.tabId).length === 0 && whereItLeads(hint) !== "elsewhere") this.lifecycle.onNextLeft?.();
    throw new Error(guard.reason ?? "该按钮疑似提交/发送控件，Agent 禁止点击；请让用户手动完成提交");
  }

  /** Only what is recognised is pressed. Mail sites have a list of their own for that. */
  #allow(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string, wanted?: SafeKind): Allowed {
    if (ctx.origin && browserSitePolicyForOrigin(ctx.origin)) return { kind: "mail" };
    const safe: SafeClick = safeClick(hint);
    if (safe.kind && (!wanted || safe.kind === wanted)) return safe;
    throw new Error(leftNote({ ...this.#leave(hint, ctx, fillId), why: safe.kind ? "它看起来不是要回答的一项" : safe.why }));
  }

  #leave(hint: ClickTargetHint, ctx: ActiveTabContext, fillId: string): { text: string; place?: ClickTargetHint["place"]; marked: boolean } {
    const button = { fillId, text: shownBy(readableHint(hint))[0]?.slice(0, 60) ?? "", place: hint.place };
    return { ...button, marked: this.lifecycle.onLeftToUser?.(ctx, button) ?? false };
  }
}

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
