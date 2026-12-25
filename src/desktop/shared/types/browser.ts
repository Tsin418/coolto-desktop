import type { BrowserAgentChromeView } from "./browser-agent.js";
import type { BrowserJobsShellApi, BrowserPageFormView } from "./browser-jobs.js";

/** A question of the form that the user still has to look at. */
export interface BrowserFillLeftView {
  label: string;
  personal: boolean;
  fillId?: string;
  reason?: "yours" | "missed" | "changed" | "decide" | "kept" | "empty";
}

export interface BrowserFillRecordView {
  fillId: string;
  label: string;
  elementType:
    | "input"
    | "textarea"
    | "select"
    | "checkbox"
    | "radio"
    | "contenteditable"
    | "choice";
  writtenValue: string;
  /** What the page says against the value. */
  problem?: string;
  decision: "pending" | "accepted" | "rejected";
}

export type BrowserPageType =
  | "jd"
  | "job_application_form"
  | "webmail_compose"
  | "unknown";

export type BrowserFillStatus = "idle" | "filling" | "reviewing" | "complete";
export type BrowserLocale = "zh-CN" | "en-US";
export type BrowserLoadPhase =
  | "idle"
  | "starting"
  | "committed"
  | "dom-ready"
  | "complete"
  | "failed";

export interface BrowserNavigationFailure {
  code: number;
  description: string;
  url: string;
}

export interface BrowserFindState {
  activeMatchOrdinal: number;
  matches: number;
  open: boolean;
  query: string;
}

export interface BrowserPermissionNotice {
  createdAt: string;
  origin: string | null;
  permission: string;
}

export type BrowserDownloadStatus =
  | "progressing"
  | "completed"
  | "cancelled"
  | "interrupted";

export interface BrowserDownloadView {
  id: string;
  filename: string;
  sourceOrigin: string | null;
  status: BrowserDownloadStatus;
  receivedBytes: number;
  totalBytes: number;
  startedAt: string;
  updatedAt: string;
}

export interface BrowserDownloadPopoverViewState {
  downloads: BrowserDownloadView[];
  locale: BrowserLocale;
  theme: "light" | "dark";
}

export interface BrowserDownloadPopoverApi {
  ready(): void;
  close(): void;
  /** Stops a running download and removes its partial file. */
  cancel(downloadId: string): void;
  dismiss(downloadId: string): void;
  /** Opens the folder that holds a finished download. */
  reveal(downloadId: string): void;
  onStateChanged(
    listener: (state: BrowserDownloadPopoverViewState) => void,
  ): () => void;
  onFocus(listener: () => void): () => void;
}

export interface BrowserState {
  isOpen: boolean;
  currentUrl: string | null;
  pageTitle: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  pageType: BrowserPageType;
  fillStatus: BrowserFillStatus;
}

export interface BrowserOpenInput {
  url?: string;
  /** Shows this tab if it is still open; otherwise `url` is loaded in a new one. */
  tabId?: string;
  theme?: "light" | "dark";
  locale?: BrowserLocale;
}

export interface BrowserPageHandoffView {
  title: string;
  url: string;
  /** The last two go on with a form of several pages, after the user went through one of them. */
  intent?: "context" | "analyze_jd" | "fill_form" | "press_next" | "next_page" | "pressed";
  /** With `pressed`: what the button says that the user pressed. */
  button?: string;
  /** The saved job the page belongs to, when it is known. */
  job?: { jdId?: string; title: string; company: string; resumeTitle?: string; referral?: { contact: string; code: string } };
  /** The tab with the form: its next pages go to the same chat. */
  tabId?: string;
  /** How many fields this computer has filled in already; the request says so. */
  prefilled?: number;
  /** Lets the request that follows from the user's click write on this page, once. */
  ticket?: string;
}

/** `no_form`: the page shows none yet. `embedded`: the form is another site's, inside the page. */
/** `unsure`: a form of the same site is shown, and the user says whether it is this job's. */
export type BrowserFormShown = "shown" | "unsure" | "none";
/** `other_site`: the form is on another site than the job, so the user looks at it and clicks there. */
export type BrowserFillStart = "filling" | "no_form" | "embedded" | "other_site" | "busy";

export interface BrowserTabState {
  id: string;
  title: string;
  url: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  faviconUrl: string | null;
  failure: BrowserNavigationFailure | null;
  loadPhase: BrowserLoadPhase;
  find: BrowserFindState;
  zoomFactor: number;
}

export interface BrowserShellState {
  tabs: BrowserTabState[];
  activeTabId: string | null;
  theme: "light" | "dark";
  locale: BrowserLocale;
  platform: DesktopPlatform;
  isMaximized: boolean;
  agentInspectorOpen: boolean;
  agentControl: BrowserAgentChromeView | null;
  downloadPopoverOpen: boolean;
  downloads: BrowserDownloadView[];
  permissionNotice: BrowserPermissionNotice | null;
  /** The application form on the open page, when there is one. */
  pageForm: BrowserPageFormView | null;
}

export interface BrowserShellApi extends BrowserJobsShellApi {
  platform: DesktopPlatform;
  ready(locale?: BrowserLocale): void;
  requestState(): void;
  newTab(): void;
  closeTab(tabId: string): void;
  selectTab(tabId: string): void;
  navigate(url: string): void;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stopLoading(): void;
  reportChromeHeight(height: number): void;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  closeWindow(): void;
  pauseAgent(): void;
  resumeAgent(): void;
  takeoverAgent(): void;
  stopAgent(): void;
  dismissDownload(downloadId: string): void;
  toggleDownloadPopover(): void;
  /** The native menu with what the chat can do with this page. */
  openPageMenu(): void;
  /** Hands the page to the chat at once, without the menu. */
  analyzePageInApp(): void;
  dismissPermissionNotice(): void;
  toggleAgentInspector(): void;
  searchFind(query: string): void;
  findNext(direction: "next" | "previous"): void;
  closeFind(): void;
  resetZoom(): void;
  onStateChanged(listener: (state: BrowserShellState) => void): () => void;
  onFocusAddress(listener: () => void): () => void;
  onFocusFind(listener: () => void): () => void;
  onFocusAgentCapsule(listener: () => void): () => void;
  onFocusDownloads(listener: () => void): () => void;
}

export type DesktopPlatform =
  | "aix"
  | "darwin"
  | "freebsd"
  | "linux"
  | "openbsd"
  | "sunos"
  | "win32"
  | "android"
  | "haiku"
  | "cygwin"
  | "netbsd";
