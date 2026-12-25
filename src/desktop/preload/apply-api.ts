import { ipcRenderer } from "electron";

import type { ApplyDesktopApi } from "../shared/types/apply.js";

export const applyPreloadApi: ApplyDesktopApi = {
  get: (jdId) => ipcRenderer.invoke("apply:get", jdId),
  saveMessage: (input) => ipcRenderer.invoke("apply:save-message", input),
  saveChoice: (input) => ipcRenderer.invoke("apply:save-choice", input),
  saveDelivery: (input) => ipcRenderer.invoke("apply:save-delivery", input),
  saveLink: (input) => ipcRenderer.invoke("apply:save-link", input),
  write: (input) => ipcRenderer.invoke("apply:write", input),
  cancelWrite: (requestId) => ipcRenderer.invoke("apply:cancel-write", requestId),
  exportResume: (input) => ipcRenderer.invoke("apply:export-resume", input),
  showExport: (jdId) => ipcRenderer.invoke("apply:show-export", jdId),
  copyExport: (jdId) => ipcRenderer.invoke("apply:copy-export", jdId),
  openMail: (input) => ipcRenderer.invoke("apply:open-mail", input),
  openReplyMail: (input) => ipcRenderer.invoke("apply:open-reply-mail", input),
};
