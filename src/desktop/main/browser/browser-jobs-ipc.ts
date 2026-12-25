import type { IpcMain, IpcMainInvokeEvent } from "electron";

import type { ApplyDraft } from "../../../apply/apply-types.js";
import { referralFor, companyReferral, type ReferredRecord } from "../../../apply/referral.js";
import { readJobPage } from "../../../jd/page/read-job-page.js";
import type { BrowserSaveJobInput } from "../../shared/types/browser-jobs.js";
import type { JobPageReading } from "../jd-library/job-page-reading.js";
import { appliedNames } from "./browser-applied-names.js";
import { resumeForJob, type JobOfPages, type ResumeOfJob } from "./browser-current-job.js";
import { jobsToApplyTo } from "./browser-home-jobs.js";
import { BROWSER_JOBS_CHANNELS } from "./browser-ipc-channels.js";
import { BrowserJobCapture, type JobLibrary } from "./browser-job-capture.js";
import { jobOfTrail } from "./browser-job-trail.js";
import { readKnownFacts, type QuickFactSources } from "./browser-quick-fill-facts.js";
import { userPressed } from "./browser-user-input.js";
import type { BrowserWindowManager } from "./browser-window-manager.js";

const MAX_NAME = 300;
const CLICK_MS = 3_000;
const MAX_SELECTED = 100;
const PLAIN: JobPageReading = { read: (url) => readJobPage(url), stop: () => undefined };

interface LibrarySources {
  jds: JobLibrary;
  resumes: { listResumes(): Promise<ResumeOfJob[]> };
  applications: { listApplications(options: { limit: number }): Promise<{ items: Array<{ jdId: string | null } & ReferredRecord> }> };
  applyDrafts: { get(jdId: string): Promise<ApplyDraft> };
}
type LibraryWithFacts = LibrarySources & QuickFactSources;
type JobsHost = Pick<BrowserWindowManager, "shellWebContents" | "readOpenPage" | "requestInApp" | "forms" | "abortFill">;

export function registerBrowserJobsIpc(
  ipcMain: IpcMain, manager: JobsHost, library: () => Promise<JobLibrary>, saved: () => void = () => undefined, pages: JobPageReading = PLAIN,
): void {
  const C = BROWSER_JOBS_CHANNELS;
  const capture = new BrowserJobCapture({
    readPage: () => manager.readOpenPage(), readLink: (url) => pages.read(url), library,
  });
  const handle = (channel: string, run: (input: unknown) => Promise<unknown>): void => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, input: unknown) => {
      if (event.sender !== manager.shellWebContents()) throw new Error("Unauthorized browser IPC sender");
      return run(input);
    });
  };
  handle(C.read, () => capture.read());
  // A list can fail half way, so what was saved before is told as well.
  handle(C.save, (input) => capture.saveJob(parseJob(input)).finally(saved));
  // Closing the browser window ends the reading of the pages it asked for.
  handle(C.saveList, (input) => {
    const list = parseList(input);
    const shell = manager.shellWebContents();
    const stop = () => pages.stop();
    shell?.once("destroyed", stop);
    return capture.saveJobs(list).finally(() => { shell?.removeListener("destroyed", stop); saved(); });
  });
  handle(C.stopReading, async () => pages.stop());
  const on = (channel: string, run: (input: unknown) => void): void => {
    ipcMain.removeAllListeners(channel);
    ipcMain.on(channel, (event, input: unknown) => { if (event.sender === manager.shellWebContents()) run(input); });
  };
  on(C.openInApp, (jdId) => {
    if (typeof jdId === "string" && jdId && jdId.length <= 200) manager.requestInApp({ kind: "open-job", jdId });
  });
  on(C.fillForm, () => manager.forms.fill(userPressed(manager.shellWebContents(), CLICK_MS)));
  on(C.stopFill, () => manager.abortFill());
  on(C.openFrame, () => manager.forms.openEmbedded());
  on(C.record, (company) => { void recordApplication(manager, company); });
  on(C.dismissNotice, () => manager.forms.dismiss());
  on(C.showNext, () => manager.forms.showNextButton());
  on(C.goOnAfterPress, () => manager.forms.goOnAfterPress(userPressed(manager.shellWebContents(), CLICK_MS)));
}

/** Lets the browser window look things up in the library of the user who is signed in. */
export function connectJobLibrary(manager: BrowserWindowManager, sources: () => Promise<LibraryWithFacts>): void {
  manager.forms.setJobLookup(jobLookup(sources));
  manager.forms.setKnownFacts(async (domain) => readKnownFacts(await sources(), domain));
  manager.homeJobs.connect(async () => {
    const { jds, applications } = await sources();
    const [saved, applied] = await Promise.all([jds.listJds({ limit: 500 }), applications.listApplications({ limit: 500 })]);
    return jobsToApplyTo(saved.items, applied.items);
  });
}

/** Finds the saved job behind the pages of a tab, and the resume made for it. */
type LookupSources = Pick<LibrarySources, "jds" | "resumes"> & Partial<Pick<LibrarySources, "applications" | "applyDrafts">>;

export function jobLookup(sources: () => Promise<LookupSources>): JobOfPages {
  return async (trail) => {
    const { jds, resumes, applications, applyDrafts } = await sources();
    const job = jobOfTrail(trail, (await jds.listJds({ limit: 500 })).items);
    if (!job) return undefined;
    const resume = resumeForJob(job.id, await resumes.listResumes().catch(() => []));
    // Not knowing the referral does not stop the form from being filled.
    const referral = applyDrafts && applications
      ? await referralOfJob(job, applyDrafts, applications).catch(() => undefined) : undefined;
    return { jdId: job.id, title: job.title, company: job.company ?? "", url: job.sourceUrl,
      ...(resume ? { resume } : {}), ...(referral ? { referral } : {}) };
  };
}

async function referralOfJob(
  job: { id: string; company: string | null }, drafts: LibrarySources["applyDrafts"], applications: LibrarySources["applications"],
) {
  const draft = await drafts.get(job.id);
  const before = draft.way === "referral" && !draft.referral
    ? companyReferral((await applications.listApplications({ limit: 500 })).items, job.company ?? "") : undefined;
  return referralFor(draft, before);
}

/** Asks the main window to record it: at once when nothing is missing, else in the form. */
async function recordApplication(manager: JobsHost, given: unknown): Promise<void> {
  const found = await manager.forms.jobOfPage(manager.forms.guide.filledAt());
  if (!found) return;
  const { job } = found;
  const named = typeof given === "string" && given.length <= 300 ? given.trim() : "";
  if (job && !job.company.trim() && !named) { manager.forms.askCompany(); return; }
  // The page on screen may be the thanks for it, so the link and the names come from the form before.
  const applied = manager.forms.guide.appliedPage();
  const link = job?.url ?? applied?.url;
  manager.forms.dismiss();
  manager.requestInApp({ kind: "record-application", initial: {
    deliveryMethod: "form_fill", source: "browser", appliedAt: new Date().toISOString(), ...(link ? { targetUrl: link } : {}),
    ...(job ? { jdId: job.jdId, roleName: job.title, companyName: job.company.trim() || named, ...(job.resume ? { resumeId: job.resume.id } : {}) }
      : applied ? appliedNames(applied) : {}),
  } });
}

function parseJob(value: unknown): BrowserSaveJobInput {
  const input = record(value);
  const fill = input.fill === "missing" || input.fill === "undo" ? input.fill : undefined;
  return { readId: text(input.readId), title: text(input.title), company: text(input.company), location: text(input.location), ...(fill ? { fill } : {}) };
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
