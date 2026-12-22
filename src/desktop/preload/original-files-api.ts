import { ipcRenderer } from "electron";

import type { OriginalFilesDesktopApi } from "../shared/types/original-files.js";

export const originalFilesPreloadApi: OriginalFilesDesktopApi = {
  saveCopy: (file) => ipcRenderer.invoke("original-files:save-copy", file),
  openCopy: (file) => ipcRenderer.invoke("original-files:open-copy", file),
  showCopy: (file) => ipcRenderer.invoke("original-files:show-copy", file),
};
