import type {
  BrowserShellState,
  BrowserState,
  BrowserPageHandoffView,
  BrowserAppRequest,
} from "../../shared/types.js";
import type {
  BrowserFieldWriteRecord,
  CaptchaDetection,
  FieldReviewDecision,
  OpenField,
  ReviewOutcome,
} from "../../../browser/types.js";

export const IDLE_BROWSER_STATE: BrowserState = {
  isOpen: false,
  currentUrl: null,
  pageTitle: null,
  isLoading: false,
  canGoBack: false,
  canGoForward: false,
  pageType: "unknown",
  fillStatus: "idle",
};

export interface BrowserWindowEmitters {
  emitState: (state: BrowserState) => void;
  emitShellState: (state: BrowserShellState) => void;
  emitFillProgress: (records: BrowserFieldWriteRecord[], reviewing: boolean, left?: readonly OpenField[]) => void;
  emitReviewDecision: (fillId: string, decision: FieldReviewDecision) => void;
  emitReviewComplete: (outcome: ReviewOutcome) => void;
  emitCaptchaDetected: (detection: CaptchaDetection) => void;
  openAgentTask: (taskId: string) => void;
  showApp?: () => void;
  /** `show`: brings the main window to the front, as something there waits for the user. */
  openPageInApp: (page: BrowserPageHandoffView, show?: boolean) => void;
  requestInApp: (request: BrowserAppRequest) => void;
}
