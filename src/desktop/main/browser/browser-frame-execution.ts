import type { WebContents, WebFrameMain } from "electron";

import {
  DEFAULT_PAGE_SCRIPT_TIMEOUT_MS,
  PageScriptInterruptedError,
  pageScriptBlocker,
  runPageScript,
} from "./browser-page-script.js";

export { runPageScript } from "./browser-page-script.js";

export interface FrameExecution<T> {
  framePath: string[];
  value: T;
}

export interface FrameExecutionOptions {
  /** Shared by all frames of this call. */
  timeoutMs?: number;
  signal?: AbortSignal | undefined;
}

export async function executeInSameOriginFrames<T>(
  contents: WebContents,
  script: string,
  options: FrameExecutionOptions = {},
): Promise<FrameExecution<T>[]> {
  const blocked = pageScriptBlocker(contents, options.signal);
  if (blocked) throw blocked;
  const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_PAGE_SCRIPT_TIMEOUT_MS);
  const limits = (frame?: WebFrameMain) => ({
    ...(frame ? { frame } : {}),
    timeoutMs: Math.max(0, deadline - Date.now()),
    signal: options.signal,
  });
  const main = contents.mainFrame;
  if (!main) {
    return [{ framePath: [], value: await runPageScript<T>(contents, script, limits()) }];
  }
  const frames = [
    main,
    ...main.framesInSubtree.filter((frame) => frame !== main &&
      !frame.isDestroyed() && frame.origin === main.origin),
  ];
  const results: FrameExecution<T>[] = [];
  for (const frame of frames) {
    try {
      results.push({
        framePath: frame === main ? [] : [frameLabel(frame)],
        value: await runPageScript<T>(contents, script, limits(frame)),
      });
    } catch (error) {
      // A closed/crashed tab or a cancelled run ends the whole call; a slow subframe
      // is skipped like any other subframe failure.
      if (error instanceof PageScriptInterruptedError &&
          (frame === main || error.reason !== "timeout")) throw error;
      if (frame === main) throw new Error("主页面语义脚本执行失败");
    }
  }
  return results;
}

function frameLabel(frame: WebFrameMain): string {
  return `${frame.origin}#${frame.frameTreeNodeId}`;
}
