import type { DesktopApi, DesktopUser } from "@desktop/types";

import { createDemoApplicationApi } from "./demo-application-api";
import { createDemoJobAssetsApi } from "./demo-job-assets-api";
import { createDemoBrowserApi } from "./demo-browser-api";
import { createDemoChatApis } from "./demo-chat-api";
import { createDemoPreferenceApi } from "./demo-preference-api.js";
import { createDemoMaterialApi } from "./demo-material-api.js";
import {
  createDemoLibraryApi,
  createDemoResumeDraftApi,
} from "./demo-resume-api";
import { createDemoDraft } from "./demo-resume-data";

export function createBrowserDemoApi(): DesktopApi {
  const now = new Date();
  const draft = createDemoDraft(now);
  const chat = createDemoChatApis(draft, now);
  const currentUser: DesktopUser = {
    id: "preview-user",
    email: "preview@example.com",
  };
  const childUnsupported = {
    prepareCreate: async (): Promise<never> => { throw new Error("Demo 不支持 Tracker 子记录维护"); },
    prepareUpdate: async (): Promise<never> => { throw new Error("Demo 不支持 Tracker 子记录维护"); },
    prepareDelete: async (): Promise<never> => { throw new Error("Demo 不支持 Tracker 子记录维护"); },
    executeProposal: async (): Promise<never> => { throw new Error("Demo 不支持 Tracker 子记录维护"); },
  };
  const demoRestore = async (): Promise<never> => { throw new Error("Browser Demo 不执行真实数据恢复"); };
  return {
    platform: "darwin",
    auth: {
      getCurrentUser: async () => currentUser,
      logout: async () => undefined,
      onSyncCompleted: () => () => undefined,
    },
    aiProvider: {
      get: async () => ({ baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", hasApiKey: false }),
      save: async () => { throw new Error("Browser Demo 不保存 AI 接口"); },
      test: async () => { throw new Error("Browser Demo 不连接模型服务"); },
    },
    privacy: {
      getState: async () => ({
        available: true,
        policy: {
          policyVersion: "privacy-2026-09-08-v1",
          contentHash: "demo-policy-hash",
          effectiveAt: "2026-09-08T00:00:00Z",
          changeClass: "major",
        },
        consent: {
          policyVersion: "privacy-2026-09-08-v1",
          status: "accepted",
          acceptedAt: now.toISOString(),
          decisionAt: now.toISOString(),
        },
        localAccepted: true,
        error: null,
        restrictedRecovery: false,
      }),
      accept: async () => {
        throw new Error("Browser Demo 不执行真实隐私同意");
      },
      decline: async () => {
        throw new Error("Browser Demo 不执行真实隐私同意");
      },
      exportData: async () => {
        throw new Error("Browser Demo 不执行真实数据导出");
      },
      startDeletion: async () => {
        throw new Error("Browser Demo 不执行真实账号删除");
      },
      retryDeletion: async () => {
        throw new Error("Browser Demo 不执行真实账号删除");
      },
      acknowledgeDeletion: async () => {
        throw new Error("Browser Demo 不执行真实账号删除");
      },
      getDeletionState: async () => {
        throw new Error("Browser Demo 不执行真实账号删除");
      },
      onStateChange: () => () => undefined,
      onDeletionStateChange: () => () => undefined,
    },
    shell: {
      openExternal: async () => undefined,
    },
    mailConnections: {
      providers: async () => [
        { provider: "gmail", configured: false, requiredReadScope: "gmail.readonly", sendPermissionRequested: false,
          source: "none", clientId: null, hasClientSecret: false },
        { provider: "outlook", configured: false, requiredReadScope: "Mail.Read", sendPermissionRequested: false,
          source: "none", clientId: null, hasClientSecret: false },
      ],
      list: async () => [],
      connect: async () => { throw new Error("Demo 模式未配置邮箱 OAuth"); },
      disconnect: async () => ({ provider: "gmail", accessRevoked: true }),
      cancelConnect: async () => undefined,
      saveClient: async () => { throw new Error("Demo 模式未配置邮箱 OAuth"); },
      removeClient: async () => undefined,
      readMailFile: async () => { throw new Error("邮件文件无法读取"); },
    },
    calendar: {
      status: async () => ({ supported: true, authorization: "write_only",
        canCreate: true, canModify: false,
        message: "可添加事件；改期或取消需要完整权限" }),
      requestAccess: async () => ({ supported: true, authorization: "write_only",
        canCreate: true, canModify: false,
        message: "可添加事件；改期或取消需要完整权限" }),
      syncInterview: async () => ({ outcome: "created", message: "面试已添加到系统日历" }),
      openSystemSettings: async () => undefined,
      saveInterviewFile: async () => ({ outcome: "canceled" }),
      openInterviewFile: async () => { throw new Error("Demo 不支持日历文件"); },
      linkedInterviews: async () => [],
      releaseDeleted: async () => ({ removed: 0, kept: 0 }),
      onOpenInterview: () => () => undefined,
    },
    onboarding: {
      status: async () => ({ version: 1, state: "completed", step: "completed", conversationId: null, completedAt: new Date().toISOString() }),
      start: async () => ({ status: { version: 1, state: "completed", step: "completed", conversationId: null, completedAt: new Date().toISOString() }, conversation: null }),
      advance: async () => { throw new Error("Browser Demo 不运行首次体验"); },
      openBrowserDemo: async () => undefined,
      restart: async () => undefined,
      skip: async () => ({ status: { version: 1, state: "completed", step: "completed", conversationId: null, completedAt: new Date().toISOString() }, conversation: null }),
      complete: async () => ({ status: { version: 1, state: "completed", step: "completed", conversationId: null, completedAt: new Date().toISOString() }, conversation: null }),
    },
    conversations: chat.conversations,
    attachments: chat.attachments,
    resumeDrafts: createDemoResumeDraftApi(draft),
    updates: {
      getState: async () => ({
        phase: "idle",
        currentVersion: "0.1.0",
        updateVersion: null,
        percent: null,
        message: null,
        errorStage: null,
        problem: null,
      }),
      check: async () => undefined,
      download: async () => undefined,
      install: async () => undefined,
      onStateChange: () => () => undefined,
    },
    agent: chat.agent,
    agentTasks: {
      list: async () => [],
      get: async () => { throw new Error("Demo 中没有 Agent 任务"); },
      prepare: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      prepareResumeJobLoop: async () => { throw new Error("Demo 不支持自动找岗"); },
      prepareMailScheduleLoop: async () => { throw new Error("Demo 不支持邮件日程 Loop"); },
      prepareFollowUpLoop: async () => { throw new Error("Demo 不支持跟进 Loop"); },
      prepareInterviewBriefingLoop: async () => { throw new Error("Demo 不支持简报 Loop"); },
      prepareStrategyLoop: async () => { throw new Error("Demo 不支持策略 Loop"); },
      prepareRiskDeadlineLoop: async () => { throw new Error("Demo 不支持风险 Loop"); },
      executeProposal: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      start: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      resume: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      pause: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      cancel: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      revoke: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      submissionReceipt: async () => undefined,
      delete: async () => undefined,
      prepareRetry: async () => { throw new Error("Demo 不支持 Agent 任务"); },
      startOver: async () => undefined,
      heldSubmissions: async () => [],
      resolveSubmission: async () => ({ applicationId: null }),
    },
    library: createDemoLibraryApi(),
    originalFiles: { saveCopy: async () => null, openCopy: async () => undefined, showCopy: async () => undefined },
    deliveryResumeFiles: {
      list: async () => [],
      importFile: async () => undefined,
      rename: async () => { throw new Error("Demo 不支持投递文件维护"); },
      select: async () => { throw new Error("Demo 不支持投递文件维护"); },
      delete: async () => undefined,
    },
    jobAssets: createDemoJobAssetsApi(now),
    experiences: {
      search: async () => ({ items: [], nextCursor: null }),
      get: async () => { throw new Error("Demo 中没有经历"); },
      history: async () => ({
        items: [], nextCursor: null,
      }),
      prepareCreate: async () => { throw new Error("Demo 不支持经历维护"); },
      prepareUpdate: async () => { throw new Error("Demo 不支持经历维护"); },
      prepareArchive: async () => { throw new Error("Demo 不支持经历维护"); },
      prepareRestore: async () => { throw new Error("Demo 不支持经历维护"); },
      prepareDelete: async () => { throw new Error("Demo 不支持经历维护"); },
      prepareRestoreRevision: async () => { throw new Error("Demo 不支持版本恢复"); },
      syncIssue: async () => { throw new Error("Demo 中没有同步问题"); },
      prepareAcceptServer: async () => { throw new Error("Demo 不支持冲突恢复"); },
      prepareReapply: async () => { throw new Error("Demo 不支持冲突恢复"); },
      prepareSaveAsNew: async () => { throw new Error("Demo 不支持冲突恢复"); },
      executeProposal: async () => { throw new Error("Demo 不支持经历维护"); },
    },
    profile: {
      get: async () => ({ fullName: null, contactEmail: null, email: null, phone: null,
        location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null,
        currentTitle: null, currentCompany: null, yearsOfExperience: null,
        careerStage: null, targetRoles: [], targetIndustries: [], targetLocations: [],
        preferredLanguage: "zh-CN", resumeStyle: null, syncStatus: "clean" }),
      prepareUpdate: async () => { throw new Error("Demo 不支持个人资料维护"); },
      prepareReapply: async () => { throw new Error("Demo 不支持个人资料维护"); },
      prepareAcceptServer: async () => { throw new Error("Demo 不支持个人资料维护"); },
      executeProposal: async () => { throw new Error("Demo 不支持个人资料维护"); },
    },
    preferences: createDemoPreferenceApi(),
    material: createDemoMaterialApi(),
    applications: createDemoApplicationApi(now),
    tracker: {
      detail: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
      overview: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
      syncIssues: async () => [],
      prepareRecovery: async () => { throw new Error("Demo 中没有同步问题"); },
      executeRecovery: async () => undefined,
      retryPending: async () => undefined,
    },
    interviews: childUnsupported,
    notes: childUnsupported,
    reminders: childUnsupported,
    window: {
      minimize: async () => undefined,
      toggleMaximize: async () => undefined,
      close: async () => undefined,
      reportDraftSaveState: async () => undefined,
      completeSaveBeforeClose: async () => undefined,
      onSaveBeforeClose: () => () => undefined,
      onQuitBlocked: () => () => undefined,
      quit: async () => undefined,
      desktopPrefs: async () => ({ alwaysOnTop: false, closeToTray: true }),
      setAlwaysOnTop: async (alwaysOnTop) => ({ alwaysOnTop, closeToTray: true }),
      setCloseToTray: async (closeToTray) => ({ alwaysOnTop: false, closeToTray }),
      setLanguage: async () => undefined,
    },
    data: {
      clearLocal: async () => {
        throw new Error("Browser Demo 不执行真实本地清除");
      },
      restore: {
        choose: async () => undefined, open: demoRestore, apply: demoRestore, cancel: async () => undefined,
      },
      recovery: { check: async () => ({ problem: null }), unreadable: async () => ({}), openFolder: async () => undefined, clear: demoRestore },
    },
    browser: createDemoBrowserApi(),
  };
}
