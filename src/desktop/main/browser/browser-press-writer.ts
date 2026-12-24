import type { WebContents } from "electron";

import type { ClickTargetHint } from "./browser-click-target.js";
import { runPageScript } from "./browser-page-script.js";
import { runWithBrowserClickTargetHighlight } from "./browser-target-highlight.js";
import { ensureOk, type WriteScriptResult } from "./browser-write-result.js";
import { buildClickHintScript } from "./browser-click-hint-script.js";
import { buildClickScript } from "./browser-writer-actions.js";

/**
 * 点击的两阶段：先读元素属性回传主进程判定，若判定放行再执行点击。
 * 拆两阶段是为了把「是否为提交按钮」的决策留在主进程（可测、可加正则），
 * 而不是硬塞进注入脚本里。
 */
export async function readClickTargetHint(
  contents: WebContents,
  fillId: string,
  written: readonly string[] = [],
  open: string | null = null,
): Promise<ClickTargetHint | null> {
  return runPageScript<ClickTargetHint | null>(contents, buildClickHintScript(fillId, written, open));
}

export async function performPageClick(
  contents: WebContents,
  fillId: string,
  /** What `readClickTargetHint` saw there: anything else is not pressed. */
  seen?: string,
): Promise<void> {
  const result = await runWithBrowserClickTargetHighlight(contents, fillId, () =>
    runPageScript<WriteScriptResult>(contents, buildClickScript(fillId, "click", [], seen)),
  );
  if (result?.clicked === false && result.reason !== "changed") {
    throw new Error(result.reason ?? "click 未执行");
  }
  ensureOk(result, "click");
}
