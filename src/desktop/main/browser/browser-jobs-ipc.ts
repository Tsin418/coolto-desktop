import type { IpcMain, IpcMainInvokeEvent } from "electron";

import { readJobPage } from "../../../jd/page/read-job-page.js";
import type { BrowserSaveJobInput } from "../../shared/types/browser-jobs.js";
import { BROWSER_JOBS_CHANNELS } from "./browser-ipc-channels.js";
import { BrowserJobCapture, type JobLibrary } from "./browser-job-capture.js";
import type { BrowserWindowManager } from "./browser-window-manager.js";

const MAX_NAME = 300;
const MAX_SELECTED = 100;

type JobsHost = Pick<BrowserWindowManager, "shellWebContents" | "readOpenPage" | "requestInApp">;

export function registerBrowserJobsIpc(ipcMain: IpcMain, manager: JobsHost, library: () => Promise<JobLibrary>): void {
  const C = BROWSER_JOBS_CHANNELS;
  const capture = new BrowserJobCapture({
    readPage: () => manager.readOpenPage(), readLink: (url) => readJobPage(url), library,
  });
  const handle = (channel: string, run: (input: unknown) => Promise<unknown>): void => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, input: unknown) => {
      if (event.sender !== manager.shellWebContents()) throw new Error("Unauthorized browser IPC sender");
      return run(input);
    });
  };
  handle(C.read, () => capture.read());
  handle(C.save, (input) => capture.saveJob(parseJob(input)));
  handle(C.saveList, (input) => capture.saveJobs(parseList(input)));
  ipcMain.removeAllListeners(C.openInApp);
  ipcMain.on(C.openInApp, (event, jdId: unknown) => {
    if (event.sender !== manager.shellWebContents()) return;
    if (typeof jdId === "string" && jdId && jdId.length <= 200) manager.requestInApp({ kind: "open-job", jdId });
  });
}

function parseJob(value: unknown): BrowserSaveJobInput {
  const input = record(value);
  return { readId: text(input.readId), title: text(input.title), company: text(input.company), location: text(input.location) };
}

function parseList(value: unknown): { readId: string; urls: string[] } {
  const { readId, urls } = record(value);
  if (!Array.isArray(urls) || !urls.length || urls.length > MAX_SELECTED) throw new Error("请选择要保存的岗位");
  return { readId: text(readId), urls: urls.map((url) => text(url, 4_096)) };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("岗位信息无效");
  return value as Record<string, unknown>;
}

function text(value: unknown, limit = MAX_NAME): string {
  if (typeof value !== "string" || value.length > limit) throw new Error("岗位名称、公司和地点都不能超过 300 个字符");
  return value.trim();
}
