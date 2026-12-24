import { contextBridge, ipcRenderer } from "electron";

import type { FillPadWindowApi } from "../shared/types/fill-pad.js";

const api: FillPadWindowApi = {
  platform: process.platform,
  get: () => ipcRenderer.invoke("fill-pad:get"),
  copy: (id, dateStyle) => ipcRenderer.invoke("fill-pad:copy", { id, dateStyle }),
  reveal: (id) => ipcRenderer.invoke("fill-pad:reveal", id),
  copyResume: (jdId) => ipcRenderer.invoke("fill-pad:copy-resume", jdId),
  record: (input) => ipcRenderer.invoke("fill-pad:record", input),
  undo: () => ipcRenderer.invoke("fill-pad:undo"),
  showPage: (page) => ipcRenderer.invoke("fill-pad:show-page", page),
  close: () => ipcRenderer.invoke("fill-pad:close"),
  onChanged: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on("fill-pad:changed", handler);
    return () => ipcRenderer.removeListener("fill-pad:changed", handler);
  },
};

contextBridge.exposeInMainWorld("cooltoPad", api);
