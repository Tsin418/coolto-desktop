import { ipcRenderer } from "electron";

import type { DesktopApi } from "../shared/types.js";

export const dataPreloadApi: DesktopApi["data"] = {
  clearLocal: () => ipcRenderer.invoke("data:clear-local"),
  restore: {
    choose: () => ipcRenderer.invoke("data:restore:choose"),
    open: (input) => ipcRenderer.invoke("data:restore:open", input),
    apply: (restoreId) => ipcRenderer.invoke("data:restore:apply", restoreId),
    cancel: (restoreId) => ipcRenderer.invoke("data:restore:cancel", restoreId),
  },
  recovery: {
    check: () => ipcRenderer.invoke("data:recovery:check"),
    unreadable: () => ipcRenderer.invoke("data:recovery:unreadable"),
    openFolder: () => ipcRenderer.invoke("data:recovery:open-folder"),
    clear: () => ipcRenderer.invoke("data:recovery:clear"),
  },
};
