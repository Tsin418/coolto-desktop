import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import { applicationEntryUrl } from "./browser-application-entry.js";
import type { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { evaluateClickTarget, type ClickTargetHint } from "./browser-click-guards.js";
import { performPageClick, readClickTargetHint } from "./browser-press-writer.js";
import { sendGuardOf } from "./browser-send-guard.js";
import { actOnWhatWasSeen } from "./browser-write-result.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import { goOnWord } from "./browser-go-on-words.js";
import { whereItLeads } from "./browser-next-step.js";
import { readableHint, shownBy } from "./browser-click-words.js";
import { hidesFromOthers } from "./browser-commit-words.js";
import type { ActiveTabContext, ActiveTabResolver } from "./browser-page-operator-ports.js";

export interface PageClickOutcome {
  /** Tabs the page opened in the background. */
  openedTabIds: string[];
  /** The link was opened as an address in this tab; nothing was pressed. */
  openedUrl?: string;
  /** The page wanted to send the application after the click and was held back. */
  stopped?: boolean;
}

/** Presses one element for the Agent, or opens the link that leads to the application form. */
export class BrowserPageClick {
  public constructor(
    private readonly tabs: ActiveTabResolver,
    private readonly choices: BrowserChoiceWatcher,
    private readonly fillLog: BrowserFillLog,
    private readonly onNextLeft?: () => void,
  ) {}

  /** For an answer, such as an entry of a list. What opens another page is none, and would lose what is filled in. */
  public async assertAllowed(ctx: ActiveTabContext, fillId: string, unticks = false): Promise<string | undefined> {
    const hint = await this.#hintOf(ctx, fillId);
    this.#judge(hint, ctx);
    const hides = unticks ? hidesFromOthers(shownBy(readableHint(hint))) : "";
    if (hides) throw new Error(`取消「${hides.slice(0, 40)}」会让别人看到用户的资料，要由用户自己决定，没有取消`);
    if ([hint, ...hint.reaches ?? []].some(({ leaves }) => leaves)) {
      throw new Error("leaves_page：这一项是打开另一个网页的链接，不是答案，没有点；点了会丢掉已经填好的内容");
    }
    return hint.seen;
  }

  public async click(ctx: ActiveTabContext, fillId: string): Promise<PageClickOutcome> {
    const hint = await this.#hintOf(ctx, fillId);
    const entry = this.fillLog.list(ctx.tabId).length === 0 ? applicationEntryUrl(hint, ctx.origin, () => ctx.webContents.getURL()) : null;
    if (entry && this.tabs.navigate) {
      this.tabs.navigate(entry);
      return { openedTabIds: [], openedUrl: entry };
    }
    this.#judge(hint, ctx);
    const before = new Set(this.tabs.openTabIds?.() ?? []);
    const guard = sendGuardOf(ctx.webContents);
    await guard.arm("click");
    const look = async () => {
      const now = await this.#hintOf(ctx, fillId);
      this.#judge(now, ctx);
      return now;
    };
    const picked = await this.choices.around(ctx.webContents, ctx.tabId, fillId,
      () => actOnWhatWasSeen(hint, look, ({ seen }) => performPageClick(ctx.webContents, fillId, seen)));
    if (goOnWord(hint)) await nextPageShown(ctx.webContents);
    if (picked) this.fillLog.record(picked.fillId, picked.meta, ctx.tabId, urlOf(ctx.webContents));
    return {
      openedTabIds: (this.tabs.openTabIds?.() ?? []).filter((id) => !before.has(id)), ...(await guard.takeStopped() ? { stopped: true } : {}),
    };
  }

  async #hintOf(ctx: ActiveTabContext, fillId: string): Promise<ClickTargetHint> {
    const url = urlOf(ctx.webContents);
    const hint = await readClickTargetHint(ctx.webContents, fillId, this.fillLog.writtenHere(ctx.tabId, url));
    if (!hint) throw new Error("目标元素不存在（element_not_found）");
    return hint.around ? { ...hint, around: { ...hint.around, afterForm: this.fillLog.writtenOnSite(ctx.tabId, url) } } : hint;
  }

  #judge(hint: ClickTargetHint, ctx: ActiveTabContext): void {
    const guard = evaluateClickTarget(hint, ctx.origin);
    if (guard.allow) return;
    // Answers that still wait for a review come first; after it the form guide asks for this click.
    if (this.fillLog.list(ctx.tabId).length === 0 && whereItLeads(hint) !== "elsewhere") this.onNextLeft?.();
    throw new Error(guard.reason ?? "该按钮疑似提交/发送控件，Agent 禁止点击；请让用户手动完成提交");
  }
}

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
