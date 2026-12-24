import { ipcRenderer } from "electron";

import type { DesktopApi } from "../shared/types.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const jobSearchPreloadApi: DesktopApi["jobSearch"] = {
  state: () => ipcRenderer.invoke("job-search:state"),
  search: (input) => ipcRenderer.invoke("job-search:search", input),
  onProgress: (listener) => subscribeIpc("job-search:progress", listener),
  sites: (query) => ipcRenderer.invoke("job-search:sites", query),
  detail: (jobId) => ipcRenderer.invoke("job-search:detail", jobId),
  save: (jobIds) => ipcRenderer.invoke("job-search:save", jobIds),
  keep: (input) => ipcRenderer.invoke("job-search:keep", input),
  dismiss: (input) => ipcRenderer.invoke("job-search:dismiss", input),
  follow: (address) => ipcRenderer.invoke("job-search:follow", address),
  unfollow: (companyId) => ipcRenderer.invoke("job-search:unfollow", companyId),
  check: (companyId) => ipcRenderer.invoke("job-search:check", companyId),
  setCompanyFilter: (filter) => ipcRenderer.invoke("job-search:set-company-filter", filter),
  setWatch: (watch) => ipcRenderer.invoke("job-search:set-watch", watch),
  last: () => ipcRenderer.invoke("job-search:last"),
  seen: (companyId) => ipcRenderer.invoke("job-search:seen", companyId),
  board: (address) => ipcRenderer.invoke("job-search:board", address),
  onChanged: (listener) => subscribeIpc("job-search:changed", listener),
};
