import { ipcRenderer } from "electron";
import type { DesktopApi } from "../shared/types.js";
import { subscribeIpc } from "./ipc-helpers.js";

export const agentTasksPreloadApi: DesktopApi["agentTasks"] = {
  list: () => ipcRenderer.invoke("agent-tasks:list"),
  get: (taskId) => ipcRenderer.invoke("agent-tasks:get", taskId),
  prepareResumeJobLoop: (input) =>
    ipcRenderer.invoke("agent-tasks:prepare-resume-job-loop", input),
  prepareMailScheduleLoop: (input) =>
    ipcRenderer.invoke("agent-tasks:prepare-mail-schedule-loop", input),
  executeProposal: (id) => ipcRenderer.invoke("agent-tasks:execute-proposal", id),
  start: (id) => ipcRenderer.invoke("agent-tasks:start", id),
  resume: (id) => ipcRenderer.invoke("agent-tasks:resume", id),
  pause: (id) => ipcRenderer.invoke("agent-tasks:pause", id),
  cancel: (id) => ipcRenderer.invoke("agent-tasks:cancel", id),
  submissionReceipt: (id) =>
    ipcRenderer.invoke("agent-tasks:submission-receipt", id),
  delete: (id) => ipcRenderer.invoke("agent-tasks:delete", id),
  saveLead: (taskId, leadId) => ipcRenderer.invoke("agent-tasks:save-lead", taskId, leadId),
  dismissLead: (taskId, leadId, dismissed) =>
    ipcRenderer.invoke("agent-tasks:dismiss-lead", taskId, leadId, dismissed),
  prepareRetry: (id) => ipcRenderer.invoke("agent-tasks:prepare-retry", id),
  startOver: () => ipcRenderer.invoke("agent-tasks:start-over"),
  heldSubmissions: () => ipcRenderer.invoke("agent-tasks:held-submissions"),
  resolveSubmission: (id, decision) =>
    ipcRenderer.invoke("agent-tasks:resolve-submission", id, decision),
  onOpenConversation: (listener) => subscribeIpc("agent-tasks:open-conversation", listener),
};
