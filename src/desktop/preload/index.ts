import { contextBridge, ipcRenderer, webUtils } from "electron";

import type {
  AgentPromptInput,
  AttachmentRemoveInput,
  ApprovalResolveInput,
  BrowserOpenInput,
  BrowserState,
  DesktopAgentEvent,
  DesktopApi,
} from "../shared/types.js";
import { dataPreloadApi } from "./data-api.js";
import { onboardingPreloadApi } from "./onboarding-api.js";
import { agentTasksPreloadApi } from "./agent-tasks-api.js";
import { calendarPreloadApi } from "./calendar-api.js";
import { mailboxesPreloadApi } from "./mailboxes-api.js";
import { jobSearchPreloadApi } from "./job-search-api.js";
import { childApi, subscribeIpc } from "./ipc-helpers.js";
import { conversationPreloadApi } from "./conversation-api.js";
import { answersPreloadApi } from "./answers-api.js";
import { materialPreloadApi } from "./material-api.js";
import { applyPreloadApi } from "./apply-api.js";
import { fillPadPreloadApi } from "./fill-pad-api.js";
import { originalFilesPreloadApi } from "./original-files-api.js";
import { jobAssetsPreloadApi } from "./job-assets-api.js";
import { aiProviderPreloadApi } from "./ai-provider-api.js";

const api: DesktopApi = {
  platform: process.platform,
  aiProvider: aiProviderPreloadApi,
  privacy: {
    exportData: (options) => ipcRenderer.invoke("privacy:export", options),
  },
  shell: {
    openExternal: (url: string) =>
      ipcRenderer.invoke("shell:open-external", url),
  },
  conversations: conversationPreloadApi,
  attachments: {
    list: (conversationId) =>
      ipcRenderer.invoke("attachments:list", conversationId),
    select: (conversationId) =>
      ipcRenderer.invoke("attachments:select", conversationId),
    selectFile: (conversationId, file) => {
      const inputPath = webUtils.getPathForFile(file);
      return inputPath
        ? ipcRenderer.invoke("attachments:capture-file", conversationId, inputPath)
        : Promise.resolve(undefined);
    },
    remove: (input: AttachmentRemoveInput) =>
      ipcRenderer.invoke("attachments:remove", input),
    restore: (input: AttachmentRemoveInput) =>
      ipcRenderer.invoke("attachments:restore", input),
    resumeKind: (input) => ipcRenderer.invoke("attachments:resume-kind", input),
    keepOriginal: (input) => ipcRenderer.invoke("attachments:keep-original", input),
  },
  resumeDrafts: {
    list: () => ipcRenderer.invoke("resume-drafts:list"),
    get: (artifactId) => ipcRenderer.invoke("resume-drafts:get", artifactId),
    edit: (input) => ipcRenderer.invoke("resume-drafts:edit", input),
    setLineSpacing: (input) =>
      ipcRenderer.invoke("resume-drafts:set-line-spacing", input),
    fitToPage: (input) => ipcRenderer.invoke("resume-drafts:fit-page", input),
    restore: (input) => ipcRenderer.invoke("resume-drafts:restore", input),
    accept: (artifactId) =>
      ipcRenderer.invoke("resume-drafts:accept", artifactId),
    reject: (artifactId) =>
      ipcRenderer.invoke("resume-drafts:reject", artifactId),
    exportPdf: (input) =>
      ipcRenderer.invoke("resume-drafts:export-pdf", input),
    save: (input) => ipcRenderer.invoke("resume-drafts:save", input),
  },
  updates: {
    getState: () => ipcRenderer.invoke("updates:state"),
    check: () => ipcRenderer.invoke("updates:check"),
    download: () => ipcRenderer.invoke("updates:download"),
    install: () => ipcRenderer.invoke("updates:install"),
    onStateChange: (listener) =>
      subscribeIpc("updates:event", listener),
  },
  library: {
    list: () => ipcRenderer.invoke("library:list"),
    preview: (resumeId) => ipcRenderer.invoke("library:preview", resumeId),
    archive: (input) => ipcRenderer.invoke("library:archive", input),
  },
  deliveryResumeFiles: {
    list: () => ipcRenderer.invoke("delivery-resume-files:list"),
    importFile: () => ipcRenderer.invoke("delivery-resume-files:import"),
    rename: (input) => ipcRenderer.invoke("delivery-resume-files:rename", input),
    select: (input) => ipcRenderer.invoke("delivery-resume-files:select", input),
    delete: (input) => ipcRenderer.invoke("delivery-resume-files:delete", input),
    preview: (input) => ipcRenderer.invoke("delivery-resume-files:preview", input),
    text: (input) => ipcRenderer.invoke("delivery-resume-files:text", input),
  },
  jobAssets: jobAssetsPreloadApi,
  apply: applyPreloadApi,
  fillPad: fillPadPreloadApi,
  experiences: {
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
  },
  profile: {
    get: () => ipcRenderer.invoke("profile:get"),
    prepareUpdate: (changes) => ipcRenderer.invoke("profile:prepare-update", changes),
    prepareReapply: (changes) => ipcRenderer.invoke("profile:prepare-reapply", changes),
    prepareAcceptServer: () => ipcRenderer.invoke("profile:prepare-accept-server"),
    executeProposal: (id) => ipcRenderer.invoke("profile:execute-proposal", id),
  },
  answers: answersPreloadApi,
  material: materialPreloadApi,
  originalFiles: originalFilesPreloadApi,
  applications: {
    list: (options) => ipcRenderer.invoke("applications:list", options),
    references: () => ipcRenderer.invoke("applications:references"),
    get: (applicationId) => ipcRenderer.invoke("applications:get", applicationId),
    prepareCreate: (input) => ipcRenderer.invoke("applications:prepare-create", input),
    prepareUpdate: (input) => ipcRenderer.invoke("applications:prepare-update", input),
    prepareTransition: (input) =>
      ipcRenderer.invoke("applications:prepare-transition", input),
    prepareDelete: (applicationId) =>
      ipcRenderer.invoke("applications:prepare-delete", applicationId),
    executeProposal: (proposalId) =>
      ipcRenderer.invoke("applications:execute-proposal", proposalId),
    restoreDeleted: (applicationId) => ipcRenderer.invoke("applications:restore-deleted", applicationId),
    saveSheet: (content) => ipcRenderer.invoke("applications:save-sheet", content),
  },
  tracker: {
    detail: (applicationId) => ipcRenderer.invoke("tracker:detail", applicationId),
    overview: () => ipcRenderer.invoke("tracker:overview"),
    mutedInterviews: () => ipcRenderer.invoke("tracker:muted-interviews"),
    muteInterview: (input) => ipcRenderer.invoke("tracker:mute-interview", input),
    syncIssues: () => ipcRenderer.invoke("tracker:sync-issues"),
    prepareRecovery: (input) => ipcRenderer.invoke("tracker:prepare-recovery", input),
    executeRecovery: (id) => ipcRenderer.invoke("tracker:execute-recovery", id),
  },
  interviews: childApi("interviews"),
  notes: childApi("notes"),
  reminders: childApi("reminders"),
  agent: {
    prompt: (input: AgentPromptInput) =>
      ipcRenderer.invoke("agent:prompt", input),
    cancel: () => ipcRenderer.invoke("agent:cancel"),
    pendingApprovals: (conversationId) =>
      ipcRenderer.invoke("agent:pending-approvals", conversationId),
    resolveApproval: (input: ApprovalResolveInput) =>
      ipcRenderer.invoke("agent:resolve-approval", input),
    onEvent: (listener) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        payload: {
          conversationId: string;
          event: DesktopAgentEvent;
        },
      ): void => listener(payload.conversationId, payload.event);
      ipcRenderer.on("agent:event", handler);
      return () => ipcRenderer.removeListener("agent:event", handler);
    },
  },
  mailConnections: {
    providers: () => ipcRenderer.invoke("mail-connections:providers"),
    list: () => ipcRenderer.invoke("mail-connections:list"),
    connect: (provider) => ipcRenderer.invoke("mail-connections:connect", provider),
    disconnect: (connectionId) =>
      ipcRenderer.invoke("mail-connections:disconnect", connectionId),
    cancelConnect: () => ipcRenderer.invoke("mail-connections:cancel-connect"),
    saveClient: (provider, input) => ipcRenderer.invoke("mail-connections:save-client", provider, input),
    removeClient: (provider) => ipcRenderer.invoke("mail-connections:remove-client", provider),
    readMailFile: (bytes) => ipcRenderer.invoke("mail-connections:read-mail-file", bytes),
    checkNotice: (request) => ipcRenderer.invoke("mail-connections:check-notice", request),
    saveNotice: (updateId, offer) => ipcRenderer.invoke("mail-connections:save-notice", updateId, offer),
  },
  mailboxes: mailboxesPreloadApi,
  calendar: calendarPreloadApi,
  jobSearch: jobSearchPreloadApi,
  onboarding: onboardingPreloadApi,
  agentTasks: agentTasksPreloadApi,
  window: {
    minimize: () => ipcRenderer.invoke("window:minimize"),
    toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
    close: () => ipcRenderer.invoke("window:close"),
    reportDraftSaveState: (state) =>
      ipcRenderer.invoke("window:draft-save-state", state),
    completeSaveBeforeClose: (success) =>
      ipcRenderer.invoke("window:save-before-close-complete", success),
    onSaveBeforeClose: (listener) =>
      subscribeIpc("window:save-before-close", listener),
    onQuitBlocked: (listener) => subscribeIpc("window:quit-blocked", listener),
    quit: () => ipcRenderer.invoke("window:quit"),
    desktopPrefs: () => ipcRenderer.invoke("window:desktop-prefs"),
    setAlwaysOnTop: (value) => ipcRenderer.invoke("window:set-always-on-top", value),
    setCloseToTray: (value) => ipcRenderer.invoke("window:set-close-to-tray", value),
    setLanguage: (language) => ipcRenderer.invoke("window:set-language", language),
  },
  data: dataPreloadApi,
  browser: {
    open: (input?: BrowserOpenInput) =>
      ipcRenderer.invoke("browser:open", input),
    close: () => ipcRenderer.invoke("browser:close"),
    goBack: () => ipcRenderer.invoke("browser:go-back"),
    goForward: () => ipcRenderer.invoke("browser:go-forward"),
    reload: () => ipcRenderer.invoke("browser:reload"),
    getState: () => ipcRenderer.invoke("browser:get-state"),
    abortFill: () => ipcRenderer.invoke("browser:abort-fill"),
    revealField: (fillId) => ipcRenderer.invoke("browser:reveal-field", fillId),
    fillOpenForm: (jdId) => ipcRenderer.invoke("browser:fill-open-form", jdId),
    showFormTab: (job) => ipcRenderer.invoke("browser:show-form-tab", job),
    stopFormWait: (jdId) => ipcRenderer.invoke("browser:stop-form-wait", jdId),
    onStateChanged: (listener: (state: BrowserState) => void) =>
      subscribeIpc("browser:state-changed", listener),
    onFillProgress: (listener) =>
      subscribeIpc("browser:fill-progress", listener),
    onReviewDecision: (listener) =>
      subscribeIpc("browser:review-decision", listener),
    onReviewComplete: (listener) =>
      subscribeIpc("browser:review-complete", listener),
    onCaptchaDetected: (listener) =>
      subscribeIpc("browser:captcha-detected", listener),
    onOpenAgentTask: (listener) =>
      subscribeIpc("browser:open-agent-task", listener),
    onOpenPageInApp: (listener) =>
      subscribeIpc("browser:open-page-in-app", listener),
    onAppRequest: (listener) => subscribeIpc("browser:app-request", listener),
  },
};

contextBridge.exposeInMainWorld("coolto", api);
