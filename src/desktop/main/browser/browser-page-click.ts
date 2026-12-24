import { applicationEntryUrl } from "./browser-application-entry.js";
import type { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { evaluateClickTarget, type ClickTargetHint } from "./browser-click-guards.js";
import { performPageClick, readClickTargetHint } from "./browser-content-writer.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import type { ActiveTabContext, ActiveTabResolver } from "./browser-page-operator-ports.js";

export interface PageClickOutcome {
  /** Tabs the page opened in the background. */
  openedTabIds: string[];
  /** The link was opened as an address in this tab; nothing was pressed. */
  openedUrl?: string;
}

/** Presses one element for the Agent, or opens the link that leads to the application form. */
export class BrowserPageClick {
  public constructor(
    private readonly tabs: ActiveTabResolver,
    private readonly choices: BrowserChoiceWatcher,
    private readonly fillLog: BrowserFillLog,
  ) {}

  public async assertAllowed(ctx: ActiveTabContext, fillId: string): Promise<void> {
    judge(await hintOf(ctx, fillId), ctx);
  }

  public async click(ctx: ActiveTabContext, fillId: string): Promise<PageClickOutcome> {
    const hint = await hintOf(ctx, fillId);
    const entry = this.fillLog.list(ctx.tabId).length === 0 ? applicationEntryUrl(hint, ctx.origin, () => ctx.webContents.getURL()) : null;
    if (entry && this.tabs.navigate) {
      this.tabs.navigate(entry);
      return { openedTabIds: [], openedUrl: entry };
    }
    judge(hint, ctx);
    const before = new Set(this.tabs.openTabIds?.() ?? []);
    const picked = await this.choices.around(ctx.webContents, ctx.tabId, fillId,
      () => performPageClick(ctx.webContents, fillId));
    if (picked) this.fillLog.record(picked.fillId, picked.meta, ctx.tabId);
    return { openedTabIds: (this.tabs.openTabIds?.() ?? []).filter((id) => !before.has(id)) };
  }
}

async function hintOf(ctx: ActiveTabContext, fillId: string): Promise<ClickTargetHint> {
  const hint = await readClickTargetHint(ctx.webContents, fillId);
  if (!hint) throw new Error("目标元素不存在（element_not_found）");
  return hint;
}

function judge(hint: ClickTargetHint, ctx: ActiveTabContext): void {
  const guard = evaluateClickTarget(hint, ctx.origin);
  if (!guard.allow) {
    throw new Error(guard.reason ?? "该按钮疑似提交/发送控件，Agent 禁止点击；请让用户手动完成提交");
  }
}
