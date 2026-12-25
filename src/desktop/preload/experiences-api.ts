import { ipcRenderer } from "electron";

import type { ExperiencesDesktopApi, ProfileDesktopApi } from "../shared/types/experiences-api.js";

export const experiencesPreloadApi: ExperiencesDesktopApi = {
  search: (options) => ipcRenderer.invoke("experiences:search", options),
  get: (experienceId) => ipcRenderer.invoke("experiences:get", experienceId),
  history: (input) => ipcRenderer.invoke("experiences:history", input),
  prepareCreate: (input) => ipcRenderer.invoke("experiences:prepare-create", input),
  prepareUpdate: (input) => ipcRenderer.invoke("experiences:prepare-update", input),
  prepareArchive: (id) => ipcRenderer.invoke("experiences:prepare-archive", id),
  prepareRestore: (id) => ipcRenderer.invoke("experiences:prepare-restore", id),
  prepareDelete: (id) => ipcRenderer.invoke("experiences:prepare-delete", id),
  prepareRestoreRevision: (input) =>
    ipcRenderer.invoke("experiences:prepare-restore-revision", input),
  syncIssue: (id) => ipcRenderer.invoke("experiences:sync-issue", id),
  prepareAcceptServer: (id) =>
    ipcRenderer.invoke("experiences:prepare-accept-server", id),
  prepareReapply: (id) => ipcRenderer.invoke("experiences:prepare-reapply", id),
  prepareSaveAsNew: (id) =>
    ipcRenderer.invoke("experiences:prepare-save-as-new", id),
  executeProposal: (id) =>
    ipcRenderer.invoke("experiences:execute-proposal", id),
};

export const profilePreloadApi: ProfileDesktopApi = {
  get: () => ipcRenderer.invoke("profile:get"),
  prepareUpdate: (changes) => ipcRenderer.invoke("profile:prepare-update", changes),
  prepareReapply: (changes) => ipcRenderer.invoke("profile:prepare-reapply", changes),
  prepareAcceptServer: () => ipcRenderer.invoke("profile:prepare-accept-server"),
  executeProposal: (id) => ipcRenderer.invoke("profile:execute-proposal", id),
};
