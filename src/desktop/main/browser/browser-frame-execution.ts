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
  userGesture?: boolean;
  /** See PageScriptOptions; reaches the frames of the page itself, not those inside of them. */
  isolated?: boolean;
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
    ...(options.userGesture === undefined ? {} : { userGesture: options.userGesture }),
  });
  if (options.isolated) {
    const values = await runPageScript<unknown>(contents, inEachFrame(script), { ...limits(), isolated: true });
    return (Array.isArray(values) ? values as T[] : []).map((value, index) => ({ framePath: index ? [`#${index}`] : [], value }));
  }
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

/** Electron runs a script of its own world in the main frame only; from there the others of the site are in reach. */
function inEachFrame(script: string): string {
  return `(() => {
  const run = (document, location) => (${script.trim().replace(/;$/u, "")});
  const values = [run(document, location)];
  for (const frame of Array.from(document.querySelectorAll('iframe,frame')).slice(0, 20)) {
    try { if (frame.contentDocument && frame.contentDocument.body) values.push(run(frame.contentDocument, frame.contentWindow.location)); } catch {}
  }
  return values;
})()`;
}

function frameLabel(frame: WebFrameMain): string {
  return `${frame.origin}#${frame.frameTreeNodeId}`;
}
