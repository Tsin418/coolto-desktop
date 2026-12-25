import type { WebContents } from "electron";

import type { BrowserWaitRequest } from "../../../browser/agent-control-types.js";
import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { PageScriptInterruptedError } from "./browser-page-script.js";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 30_000;
const POLL_MS = 100;
/** A hung poll may outlive the wait by at most this much before it is abandoned. */
const SCRIPT_MARGIN_MS = 1_000;

export async function waitForBrowserCondition(
  contents: WebContents,
  request: BrowserWaitRequest,
  signal?: AbortSignal,
): Promise<number> {
  const timeout = Math.min(
    MAX_TIMEOUT_MS,
    Math.max(POLL_MS, request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  );
  const value = request.value?.trim() ?? "";
  if (["url", "text", "element"].includes(request.kind) && !value) {
    throw new Error(`${request.kind} 等待条件必须提供 value`);
  }
  const started = Date.now();
  let idleSince: number | undefined;
  while (Date.now() - started <= timeout) {
    if (signal?.aborted) throw new Error("浏览器等待已取消");
    if (contents.isDestroyed()) throw new Error("等待期间浏览器标签页已关闭");
    const scriptTimeoutMs = Math.max(0, timeout - (Date.now() - started)) + SCRIPT_MARGIN_MS;
    const matched = await matches(contents, request, value, { timeoutMs: scriptTimeoutMs, signal })
      .catch((error: unknown) => {
        // What is waited for can come with the next page.
        if (error instanceof PageScriptInterruptedError && error.reason === "replaced") return false;
        throw waitError(error, timeout);
      });
    if (request.kind === "network_idle") {
      idleSince = matched ? idleSince ?? Date.now() : undefined;
      if (idleSince && Date.now() - idleSince >= 500) return Date.now() - started;
    } else if (matched) {
      return Date.now() - started;
    }
    await delay(POLL_MS, signal);
  }
  throw new Error(`等待浏览器条件超时（${timeout}ms）`);
}

async function matches(
  contents: WebContents,
  request: BrowserWaitRequest,
  value: string,
  limits: { timeoutMs: number; signal: AbortSignal | undefined },
): Promise<boolean> {
  if (request.kind === "load" || request.kind === "network_idle") {
    return !contents.isLoading() && !contents.isLoadingMainFrame();
  }
  if (request.kind === "url") return contents.getURL().includes(value);
  const results = await executeInSameOriginFrames<boolean>(
    contents, conditionScript(request, value), limits,
  );
  return results.some((result) => Boolean(result.value));
}

/** Keeps the wait's own messages when a poll is cut short by the page-script guard. */
function waitError(error: unknown, timeout: number): unknown {
  if (!(error instanceof PageScriptInterruptedError)) return error;
  if (error.reason === "closed") return new Error("等待期间浏览器标签页已关闭");
  if (error.reason === "aborted") return new Error("浏览器等待已取消");
  if (error.reason === "timeout") return new Error(`等待浏览器条件超时（${timeout}ms）`);
  return error;
}

function conditionScript(request: BrowserWaitRequest, value: string): string {
  const expected = JSON.stringify(value);
  if (request.kind === "text") {
    return `(() => String(document.body?.innerText || '').includes(${expected}))()`;
  }
  return `(() => { try { return !!document.querySelector(${expected}); } catch { return false; } })()`;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("浏览器等待已取消"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("浏览器等待已取消"));
    };
    // 正常到时也要摘掉监听器：signal 是整轮 agent run 共用的，否则每次轮询都会残留一个。
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
