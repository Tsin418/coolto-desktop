import { ipcRenderer } from "electron";

import type { DesktopApi } from "../shared/types.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const calendarPreloadApi: DesktopApi["calendar"] = {
  status: () => ipcRenderer.invoke("calendar:status"),
  requestAccess: (level) => ipcRenderer.invoke("calendar:request-access", level),
  syncInterview: (input) => ipcRenderer.invoke("calendar:sync-interview", input),
  openSystemSettings: () => ipcRenderer.invoke("calendar:open-system-settings"),
  saveInterviewFile: (input) => ipcRenderer.invoke("calendar:save-interview-file", input),
  openInterviewFile: (input) => ipcRenderer.invoke("calendar:open-interview-file", input),
  linkedInterviews: (id, since) => ipcRenderer.invoke("calendar:linked-interviews", id, since),
  releaseDeleted: (input) => ipcRenderer.invoke("calendar:release-deleted", input),
  onOpenInterview: (listener) => subscribeIpc("calendar:open-interview", listener),
};
