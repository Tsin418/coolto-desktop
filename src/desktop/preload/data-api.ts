import { ipcRenderer } from "electron";

import type { DesktopApi } from "../shared/types.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const dataPreloadApi: DesktopApi["data"] = {
  onChanged: (listener) => subscribeIpc("data:changed", listener),
  clearLocal: () => ipcRenderer.invoke("data:clear-local"),
  clearBrowser: () => ipcRenderer.invoke("data:clear-browser"),
  restore: {
    choose: () => ipcRenderer.invoke("data:restore:choose"),
    open: (input) => ipcRenderer.invoke("data:restore:open", input),
    apply: (restoreId) => ipcRenderer.invoke("data:restore:apply", restoreId),
    cancel: (restoreId) => ipcRenderer.invoke("data:restore:cancel", restoreId),
  },
  recovery: {
    check: () => ipcRenderer.invoke("data:recovery:check"),
    unreadable: () => ipcRenderer.invoke("data:recovery:unreadable"),
    unfinished: () => ipcRenderer.invoke("data:recovery:unfinished"),
    dismissUnfinished: () => ipcRenderer.invoke("data:recovery:dismiss-unfinished"),
    openFolder: () => ipcRenderer.invoke("data:recovery:open-folder"),
    setAside: () => ipcRenderer.invoke("data:recovery:set-aside"),
    clear: () => ipcRenderer.invoke("data:recovery:clear"),
  },
};
