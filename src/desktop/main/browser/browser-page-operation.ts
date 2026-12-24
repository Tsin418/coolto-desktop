import type { ReviewOutcome } from "../../../browser/types.js";
import { BrowserActiveOriginTracker, activeTabContext } from "./browser-active-tab.js";
import { pickLocalFiles } from "./browser-file-uploader.js";
import { BrowserPageOperatorImpl } from "./browser-page-operator.js";
import type { ActiveTabContext, WriteAccessLifecycle } from "./browser-page-operator-ports.js";
import { BrowserReviewOrchestrator } from "./browser-review-orchestrator.js";
import type { BrowserWindowHost } from "./browser-window-host.js";
import type { BrowserWindowPresentation } from "./browser-window-presentation.js";
import type { BrowserWindowEmitters } from "./browser-window-state.js";
import { BrowserWriteAccessGate } from "./browser-write-access-gate.js";

export interface BrowserPageOperation {
  operator: BrowserPageOperatorImpl;
  review: BrowserReviewOrchestrator;
  originTracker: BrowserActiveOriginTracker;
  resolveActive(): ActiveTabContext;
}

/** Everything that writes to a page, bound to the tabs of one browser window. */
export function createPageOperation(
  host: BrowserWindowHost, presentation: BrowserWindowPresentation, emitters: BrowserWindowEmitters,
  onReviewed: (outcome: ReviewOutcome) => void, onNextLeft?: () => void, onFill?: (more: boolean) => void,
): BrowserPageOperation {
  const gate = new BrowserWriteAccessGate();
  const resolveActive = (): ActiveTabContext => {
    const context = activeTabContext(host.tabs);
    if (!context) throw new Error("浏览器尚未打开或无活跃标签页，请先让用户打开要操作的页面");
    return context;
  };
  const lifecycle: WriteAccessLifecycle = {
    onGranted: () => review.startCaptchaProbe(),
    onRevoked: () => {
      review.stopCaptchaProbe();
      review.stopOverlay();
      emitters.emitFillProgress([], false);
    },
    onWritten: () => {
      emitters.emitFillProgress(operator.getFillLog(), false);
      review.written();
    },
    onNextLeft,
    // The check is on the page, so the browser comes forward with the form on it.
    onReview: (tabId) => {
      if (gate.snapshot().oneFill && tabId) { host.tabs?.select(tabId); host.focus(); }
      onFill?.(false);
    },
    onFillEnded: (more) => onFill?.(more),
    onAttention: () => emitters.showApp?.(),
  };
  const operator: BrowserPageOperatorImpl = new BrowserPageOperatorImpl(gate, {
    resolve: resolveActive,
    openTabIds: () => (host.tabs?.allTabs() ?? []).map((tab) => tab.id),
    navigate: (url) => host.tabs?.activeTab()?.navigate(url),
  }, { start: (records, openFields) => review.startReview(records, openFields) }, lifecycle,
  { pick: (options) => pickLocalFiles(host.window, options) });
  const review: BrowserReviewOrchestrator = new BrowserReviewOrchestrator({
    operator,
    activeWebContents: () => activeTabContext(host.tabs)?.webContents,
    showTab: (tabId) => host.tabs?.select(tabId),
    presentation: () => ({ locale: presentation.locale, theme: presentation.theme }),
    emitFillProgress: emitters.emitFillProgress,
    emitReviewDecision: emitters.emitReviewDecision,
    emitReviewComplete: emitters.emitReviewComplete,
    emitCaptchaDetected: emitters.emitCaptchaDetected,
    onReviewed,
  });
  return { operator, review, resolveActive, originTracker: new BrowserActiveOriginTracker(gate, lifecycle.onRevoked) };
}
