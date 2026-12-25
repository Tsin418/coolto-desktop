import { ipcRenderer } from "electron";

import type { DesktopApi } from "../shared/types.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const mailboxesPreloadApi: DesktopApi["mailboxes"] = {
  state: () => ipcRenderer.invoke("mailboxes:state"),
  connect: (input) => ipcRenderer.invoke("mailboxes:connect", input),
  cancelConnect: () => ipcRenderer.invoke("mailboxes:cancel-connect"),
  check: (id) => ipcRenderer.invoke("mailboxes:check", id),
  disconnect: (id) => ipcRenderer.invoke("mailboxes:disconnect", id),
  setNotify: (notify) => ipcRenderer.invoke("mailboxes:set-notify", notify),
  found: () => ipcRenderer.invoke("mailboxes:found"),
  text: (id) => ipcRenderer.invoke("mailboxes:text", id),
  dismiss: (id) => ipcRenderer.invoke("mailboxes:dismiss", id),
  undoNotice: (undoId, id) => ipcRenderer.invoke("mailboxes:undo-notice", undoId, id),
  onChanged: (listener) => subscribeIpc("mailboxes:changed", listener),
  onOpen: (listener) => subscribeIpc("mailboxes:open", listener),
};
