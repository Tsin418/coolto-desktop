import type {
  BrowserFillLeftView,
  BrowserFillStart,
  BrowserFormShown,
  BrowserFillRecordView,
  BrowserOpenInput,
  BrowserPageHandoffView,
  BrowserState,
} from "./browser.js";
import type { BrowserAppRequest } from "./browser-jobs.js";

export interface BrowserDesktopApi {
  open(input?: BrowserOpenInput): Promise<BrowserState>;
  close(): Promise<void>;
  goBack(): Promise<void>;
  goForward(): Promise<void>;
  reload(): Promise<void>;
  getState(): Promise<BrowserState>;
  abortFill(): Promise<void>;
  /** Shows the field on the page that was filled; false when it is not there any more. */
  revealField(fillId: string): Promise<boolean>;
  /** Asked first: brings a form of this job that is open already to the front. */
  showFormTab(job: { jdId: string; url: string }): Promise<BrowserFormShown>;
  /** Then fills the form of this job through the chat; when none shows yet, once the user gets to it. */
  fillOpenForm(jdId: string): Promise<BrowserFillStart>;
  /** The panel of this job is gone: nothing starts by itself for it any more. */
  stopFormWait(jdId: string): Promise<void>;
  onStateChanged(listener: (state: BrowserState) => void): () => void;
  onFillProgress(listener: (payload: {
    records: BrowserFillRecordView[];
    reviewing: boolean;
    left?: BrowserFillLeftView[];
    /** A button on the page waits for the user; this chat goes on after it. */
    waits?: boolean;
  }) => void): () => void;
  onReviewDecision(listener: (payload: {
    fillId: string;
    decision: "accepted" | "rejected";
  }) => void): () => void;
  onReviewComplete(listener: (payload: {
    action: "accepted" | "rejected" | "mixed";
    acceptedCount: number;
    rejectedCount: number;
  }) => void): () => void;
  onCaptchaDetected(listener: (payload: {
    kind: "recaptcha" | "hcaptcha" | "geetest" | "slider" | "image" | "unknown";
    detail?: string;
  }) => void): () => void;
  onOpenAgentTask(listener: (taskId: string) => void): () => void;
  onOpenPageInApp(listener: (page: BrowserPageHandoffView) => void): () => void;
  /** Something the user asked for in the browser window that the main window does. */
  onAppRequest(listener: (request: BrowserAppRequest) => void): () => void;
}
