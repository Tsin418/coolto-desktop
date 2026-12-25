import { ipcRenderer } from "electron";

import type { ReplySourcesDesktopApi } from "../shared/types/reply-sources.js";

export const replySourcesPreloadApi: ReplySourcesDesktopApi = {
  get: (applicationId) => ipcRenderer.invoke("reply-sources:get", applicationId),
  remember: (applicationId, source) => ipcRenderer.invoke("reply-sources:remember", applicationId, source),
  adopt: (entries) => ipcRenderer.invoke("reply-sources:adopt", entries),
};
