import type { WebContents, WebFrameMain } from "electron";

/** Upper bound for one page script when the caller gives none (a stuck page never answers). */
export const DEFAULT_PAGE_SCRIPT_TIMEOUT_MS = 15_000;

export type PageScriptInterruption = "closed" | "crashed" | "replaced" | "timeout" | "aborted";

export class PageScriptInterruptedError extends Error {
  public constructor(
    public readonly reason: PageScriptInterruption,
    message: string,
  ) {
    super(message);
    this.name = "PageScriptInterruptedError";
  }
}

export interface PageScriptOptions {
  /** Run in this frame of `contents` instead of its main frame. */
  frame?: WebFrameMain;
  timeoutMs?: number;
  signal?: AbortSignal | undefined;
  /**
   * False when the script only looks. Otherwise the page may do for some seconds what needs a click
   * of the user, such as opening a file dialog.
   */
  userGesture?: boolean;
  /**
   * Runs beside the scripts of the page, on the same document. Otherwise a page can put its own
   * functions in the place of those the script uses, and answer with more than the app can hold.
   */
  isolated?: boolean;
}

/** Above the one Electron keeps for preload scripts. */
const OWN_WORLD = 1_001;

/**
 * Runs a page script (as if the user had clicked, unless told otherwise) and always settles.
 * Electron leaves `executeJavaScript` pending forever when the tab is destroyed, the
 * renderer dies, another page is loaded, or the page is stuck in a loop; pi-agent-core then waits on the tool
 * without looking at its abort signal, so Stop could not end the run.
 */
export function runPageScript<T>(
  contents: WebContents,
  script: string,
  options: PageScriptOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const blocked = pageScriptBlocker(contents, options.signal);
    if (blocked) {
      reject(blocked);
      return;
    }
    const timeoutMs = Math.max(0, options.timeoutMs ?? DEFAULT_PAGE_SCRIPT_TIMEOUT_MS);
    // Electron keeps a script for a page that is still loading back until it is there.
    const isStarted = Boolean(options.frame) || !contents.isLoadingMainFrame?.();
    let done = false;
    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // Test doubles may be plain objects; real WebContents are always EventEmitters.
      contents.removeListener?.("destroyed", onDestroyed);
      contents.removeListener?.("render-process-gone", onGone);
      contents.removeListener?.("did-navigate", onReplaced);
      options.signal?.removeEventListener("abort", onAbort);
      settle();
    };
    const fail = (error: unknown) => finish(() => reject(error));
    const onDestroyed = () => fail(interruption("closed"));
    const onGone = () => fail(interruption("crashed"));
    const onReplaced = () => fail(interruption("replaced"));
    const onAbort = () => fail(interruption("aborted"));
    const timer = setTimeout(() => fail(interruption("timeout", timeoutMs)), timeoutMs);
    contents.on?.("destroyed", onDestroyed);
    contents.on?.("render-process-gone", onGone);
    if (isStarted) contents.on?.("did-navigate", onReplaced);
    options.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const gesture = options.userGesture ?? true;
      const running = options.isolated ? contents.executeJavaScriptInIsolatedWorld(OWN_WORLD, [{ code: script }], gesture)
        : (options.frame ?? contents).executeJavaScript(script, gesture);
      running.then(
        (value: unknown) => finish(() => resolve(value as T)),
        fail,
      );
    } catch (error) {
      fail(error);
    }
  });
}

/** The interruption a page script would hit right now, if any. */
export function pageScriptBlocker(
  contents: WebContents,
  signal?: AbortSignal,
): PageScriptInterruptedError | undefined {
  if (signal?.aborted) return interruption("aborted");
  if (contents.isDestroyed?.()) return interruption("closed");
  if (contents.isCrashed?.()) return interruption("crashed");
  return undefined;
}

function interruption(
  reason: PageScriptInterruption,
  timeoutMs = 0,
): PageScriptInterruptedError {
  switch (reason) {
    case "closed":
      return new PageScriptInterruptedError(reason, "浏览器标签页已关闭，页面脚本未完成");
    case "crashed":
      return new PageScriptInterruptedError(reason, "浏览器标签页已崩溃，请重新加载页面后再试");
    case "replaced":
      return new PageScriptInterruptedError(reason, "页面已经换了，刚才这一步没有做完");
    case "aborted":
      return new PageScriptInterruptedError(reason, "浏览器操作已取消");
    case "timeout":
      return new PageScriptInterruptedError(
        reason, `页面脚本执行超时（${timeoutMs}ms），页面可能卡住或正在跳转`,
      );
  }
}
