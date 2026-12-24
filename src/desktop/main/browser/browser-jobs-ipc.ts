import type { IpcMain, IpcMainInvokeEvent } from "electron";

import { readJobPage } from "../../../jd/page/read-job-page.js";
import type { BrowserSaveJobInput } from "../../shared/types/browser-jobs.js";
import { resumeForJob, type JobOfPages, type ResumeOfJob } from "./browser-current-job.js";
import { jobsToApplyTo } from "./browser-home-jobs.js";
import { BROWSER_JOBS_CHANNELS } from "./browser-ipc-channels.js";
import { BrowserJobCapture, type JobLibrary } from "./browser-job-capture.js";
import { jobOfTrail } from "./browser-job-trail.js";
import type { BrowserWindowManager } from "./browser-window-manager.js";

const MAX_NAME = 300;
const MAX_SELECTED = 100;

interface LibrarySources {
  jds: JobLibrary;
  resumes: { listResumes(): Promise<ResumeOfJob[]> };
  applications: { listApplications(options: { limit: number }): Promise<{ items: Array<{ jdId: string | null }> }> };
}
type JobsHost = Pick<BrowserWindowManager, "shellWebContents" | "readOpenPage" | "requestInApp" | "forms">;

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
  const on = (channel: string, run: (input: unknown) => void): void => {
    ipcMain.removeAllListeners(channel);
    ipcMain.on(channel, (event, input: unknown) => { if (event.sender === manager.shellWebContents()) run(input); });
  };
  on(C.openInApp, (jdId) => {
    if (typeof jdId === "string" && jdId && jdId.length <= 200) manager.requestInApp({ kind: "open-job", jdId });
  });
  on(C.fillForm, () => manager.forms.fill());
  on(C.openFrame, () => manager.forms.openEmbedded());
  on(C.record, () => { void recordApplication(manager); });
  on(C.dismissNotice, () => manager.forms.guide.dismiss());
  on(C.showNext, () => manager.forms.showNextButton());
}

/** Lets the browser window look things up in the library of the user who is signed in. */
export function connectJobLibrary(manager: BrowserWindowManager, sources: () => Promise<LibrarySources>): void {
  manager.forms.setJobLookup(jobLookup(sources));
  manager.homeJobs.connect(async () => {
    const { jds, applications } = await sources();
    const [saved, applied] = await Promise.all([jds.listJds({ limit: 500 }), applications.listApplications({ limit: 500 })]);
    return jobsToApplyTo(saved.items, applied.items);
  });
}

/** Finds the saved job behind the pages of a tab, and the resume made for it. */
export function jobLookup(sources: () => Promise<Omit<LibrarySources, "applications">>): JobOfPages {
  return async (trail) => {
    const { jds, resumes } = await sources();
    const job = jobOfTrail(trail, (await jds.listJds({ limit: 500 })).items);
    if (!job) return undefined;
    const resume = resumeForJob(job.id, await resumes.listResumes().catch(() => []));
    return { jdId: job.id, title: job.title, company: job.company ?? "", url: job.sourceUrl, ...(resume ? { resume } : {}) };
  };
}

/** Only opens the form of the main window. The application is recorded when the user saves it there. */
async function recordApplication(manager: JobsHost): Promise<void> {
  const found = await manager.forms.jobOfPage(manager.forms.guide.filledAt());
  if (!found) return;
  const { page, job } = found;
  manager.forms.guide.dismiss();
  manager.requestInApp({ kind: "record-application", initial: {
    deliveryMethod: "form_fill", source: "browser", appliedAt: new Date().toISOString(), targetUrl: job?.url ?? page.url,
    ...(job ? { jdId: job.jdId, roleName: job.title, companyName: job.company, ...(job.resume ? { resumeId: job.resume.id } : {}) } : {}),
  } });
}

function parseJob(value: unknown): BrowserSaveJobInput {
  const input = record(value);
  return { readId: text(input.readId), title: text(input.title), company: text(input.company), location: text(input.location) };
}

function parseList(value: unknown): { readId: string; urls: string[]; fresh: boolean; again: boolean } {
  const { readId, urls, fresh, again } = record(value);
  if (!Array.isArray(urls) || !urls.length || urls.length > MAX_SELECTED) throw new Error("请选择要保存的岗位");
  return { readId: text(readId), urls: urls.map((url) => text(url, 4_096)), fresh: fresh !== false, again: again === true };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("岗位信息无效");
  return value as Record<string, unknown>;
}

function text(value: unknown, limit = MAX_NAME): string {
  if (typeof value !== "string" || value.length > limit) throw new Error("岗位名称、公司和地点都不能超过 300 个字符");
  return value.trim();
}
