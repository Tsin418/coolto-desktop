import { ipcRenderer } from "electron";

import { subscribeIpc } from "./ipc-helpers.js";
import type { JobAssetsDesktopApi } from "../shared/types/job-assets.js";

export const jobAssetsPreloadApi: JobAssetsDesktopApi = {
  get: () => ipcRenderer.invoke("job-assets:get"),
  readJobPage: (url) => ipcRenderer.invoke("job-assets:read-job-page", url),
  stopReadingJobPages: () => ipcRenderer.invoke("job-assets:stop-reading-job-pages"),
  onJobPageOpening: (listener) => subscribeIpc("job-assets:job-page-opening", listener),
  pastedSource: (text) => ipcRenderer.invoke("job-assets:pasted-source", text),
  prepareJdCreate: (input) => ipcRenderer.invoke("job-assets:prepare-jd-create", input),
  prepareJdUpdate: (input) => ipcRenderer.invoke("job-assets:prepare-jd-update", input),
  prepareJdStatus: (input) => ipcRenderer.invoke("job-assets:prepare-jd-status", input),
  prepareJdDelete: (jdId) => ipcRenderer.invoke("job-assets:prepare-jd-delete", jdId),
  executeJdProposal: (id) => ipcRenderer.invoke("job-assets:execute-jd-proposal", id),
  renameResume: (input) => ipcRenderer.invoke("job-assets:rename-resume", input),
  copyResume: (input) => ipcRenderer.invoke("job-assets:copy-resume", input),
  prepareResumeDelete: (target) => ipcRenderer.invoke("job-assets:prepare-resume-delete", target),
  executeResumeDelete: (id) => ipcRenderer.invoke("job-assets:execute-resume-delete", id),
};
