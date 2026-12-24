import { ipcRenderer } from "electron";

import type { FillPadDesktopApi } from "../shared/types/fill-pad.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const fillPadPreloadApi: FillPadDesktopApi = {
  open: (job) => ipcRenderer.invoke("fill-pad:open", job),
  follow: (job) => ipcRenderer.invoke("fill-pad:follow", job),
  close: () => ipcRenderer.invoke("fill-pad:dismiss"),
  onRecorded: (listener) => subscribeIpc("fill-pad:recorded", listener),
  onShowPage: (listener) => subscribeIpc("fill-pad:show-page", listener),
};
