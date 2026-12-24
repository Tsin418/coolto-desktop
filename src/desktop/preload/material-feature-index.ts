import { contextBridge, ipcRenderer, webUtils } from "electron";

import type { MaterialApi } from "../shared/types/material.js";

const material: MaterialApi = {
  select: () => ipcRenderer.invoke("material:select"),
  selectFile: (file) => {
    const inputPath = webUtils.getPathForFile(file);
    return inputPath ? ipcRenderer.invoke("material:capture-file", inputPath) : Promise.resolve([]);
  },
  list: (options) => ipcRenderer.invoke("material:list", options),
  get: (materialId) => ipcRenderer.invoke("material:get", materialId),
  import: (input) => ipcRenderer.invoke("material:import", input),
  readPicture: (picture, requestId) => ipcRenderer.invoke("material:read-picture", picture, requestId),
  cancelReadPicture: (requestId) => ipcRenderer.invoke("material:read-picture-cancel", requestId),
  processOcr: (materialId) => ipcRenderer.invoke("material:ocr", materialId),
  cancelOcr: (materialId) => ipcRenderer.invoke("material:ocr-cancel", materialId),
  confirmOcr: (materialId, correctedText) =>
    ipcRenderer.invoke("material:ocr-confirm", materialId, correctedText),
  prepareRelation: (input) => ipcRenderer.invoke("material:relation:prepare", input),
  approveRelation: (proposalId) => ipcRenderer.invoke("material:relation:approve", proposalId),
  rejectRelation: (proposalId) => ipcRenderer.invoke("material:relation:reject", proposalId),
  previewDelete: (materialId) => ipcRenderer.invoke("material:delete:preview", materialId),
  cancelDelete: (token) => ipcRenderer.invoke("material:delete:cancel", token),
  confirmDelete: (token) => ipcRenderer.invoke("material:delete:confirm", token),
};

contextBridge.exposeInMainWorld("coolto", { material });
