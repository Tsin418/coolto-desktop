export const BROWSER_IPC_CHANNELS = {
  open: "browser:open",
  close: "browser:close",
  goBack: "browser:go-back",
  goForward: "browser:go-forward",
  reload: "browser:reload",
  getState: "browser:get-state",
  stateChanged: "browser:state-changed",
  fillProgress: "browser:fill-progress",
  reviewDecision: "browser:review-decision",
  reviewComplete: "browser:review-complete",
  captchaDetected: "browser:captcha-detected",
  openAgentTask: "browser:open-agent-task",
  openPageInApp: "browser:open-page-in-app",
  appRequest: "browser:app-request",
  abortFill: "browser:abort-fill",
  revealField: "browser:reveal-field",
  fillOpenForm: "browser:fill-open-form",
  showFormTab: "browser:show-form-tab",
  stopFormWait: "browser:stop-form-wait",
} as const;

/** 浏览器窗口内 chrome（标签栏 UI）与主进程之间的通道。 */
export const BROWSER_SHELL_CHANNELS = {
  ready: "browser-shell:ready",
  stateChanged: "browser-shell:state-changed",
  requestState: "browser-shell:request-state",
  newTab: "browser-shell:new-tab",
  closeTab: "browser-shell:close-tab",
  selectTab: "browser-shell:select-tab",
  navigate: "browser-shell:navigate",
  goBack: "browser-shell:go-back",
  goForward: "browser-shell:go-forward",
  reload: "browser-shell:reload",
  stopLoading: "browser-shell:stop-loading",
  chromeHeight: "browser-shell:chrome-height",
  minimize: "browser-shell:minimize",
  toggleMaximize: "browser-shell:toggle-maximize",
  closeWindow: "browser-shell:close-window",
  pauseAgent: "browser-shell:agent-pause",
  resumeAgent: "browser-shell:agent-resume",
  takeoverAgent: "browser-shell:agent-takeover",
  stopAgent: "browser-shell:agent-stop",
  dismissPermissionNotice: "browser-shell:dismiss-permission-notice",
  dismissDownload: "browser-shell:dismiss-download",
  toggleDownloadPopover: "browser-shell:toggle-download-popover",
  openPageMenu: "browser-shell:open-page-menu",
  analyzePageInApp: "browser-shell:analyze-page-in-app",
  toggleAgentInspector: "browser-shell:toggle-agent-inspector",
  searchFind: "browser-shell:search-find",
  findNext: "browser-shell:find-next",
  closeFind: "browser-shell:close-find",
  resetZoom: "browser-shell:reset-zoom",
  focusAddress: "browser-shell:focus-address",
  focusFind: "browser-shell:focus-find",
  focusAgentCapsule: "browser-shell:focus-agent-capsule",
  focusDownloads: "browser-shell:focus-downloads",
} as const;

/** Asked by the toolbar and answered: the jobs of the open page. */
export const BROWSER_JOBS_CHANNELS = {
  read: "browser-jobs:read",
  save: "browser-jobs:save",
  saveList: "browser-jobs:save-list",
  stopReading: "browser-jobs:stop-reading",
  openInApp: "browser-jobs:open-in-app",
  fillForm: "browser-jobs:fill-form",
  openFrame: "browser-jobs:open-frame",
  record: "browser-jobs:record",
  stopFill: "browser-jobs:stop-fill",
  dismissNotice: "browser-jobs:dismiss-notice",
  showNext: "browser-jobs:show-next",
  goOnAfterPress: "browser-jobs:go-on-after-press",
} as const;

export const BROWSER_AGENT_INSPECTOR_CHANNELS = {
  ready: "browser-agent-inspector:ready",
  stateChanged: "browser-agent-inspector:state-changed",
  focus: "browser-agent-inspector:focus",
  close: "browser-agent-inspector:close",
  command: "browser-agent-inspector:command",
  openTask: "browser-agent-inspector:open-task",
} as const;

export const BROWSER_DOWNLOAD_POPOVER_CHANNELS = {
  ready: "browser-download-popover:ready",
  stateChanged: "browser-download-popover:state-changed",
  focus: "browser-download-popover:focus",
  close: "browser-download-popover:close",
  cancel: "browser-download-popover:cancel",
  dismiss: "browser-download-popover:dismiss",
  reveal: "browser-download-popover:reveal",
} as const;

export type BrowserIpcChannel =
  (typeof BROWSER_IPC_CHANNELS)[keyof typeof BROWSER_IPC_CHANNELS];

export const BROWSER_INVOKE_CHANNELS: BrowserIpcChannel[] = [
  BROWSER_IPC_CHANNELS.open,
  BROWSER_IPC_CHANNELS.close,
  BROWSER_IPC_CHANNELS.goBack,
  BROWSER_IPC_CHANNELS.goForward,
  BROWSER_IPC_CHANNELS.reload,
  BROWSER_IPC_CHANNELS.getState,
  BROWSER_IPC_CHANNELS.abortFill,
  BROWSER_IPC_CHANNELS.revealField,
  BROWSER_IPC_CHANNELS.fillOpenForm,
  BROWSER_IPC_CHANNELS.showFormTab,
  BROWSER_IPC_CHANNELS.stopFormWait,
];
