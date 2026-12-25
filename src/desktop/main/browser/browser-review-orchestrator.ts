import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type {
  BrowserLocale,
} from "../../shared/types.js";
import type {
  BrowserFieldWriteRecord,
  CaptchaDetection,
  FieldReviewDecision,
  OpenField,
  ReviewOutcome,
} from "../../../browser/types.js";
import { BrowserCaptchaDetector } from "./browser-captcha-detector.js";
import { BrowserOverlayPoller } from "./browser-overlay-poller.js";
import type { BrowserPageOperatorImpl } from "./browser-page-operator.js";

const READ_OPEN_MS = 3_000;

export interface ReviewOrchestratorDeps {
  operator: BrowserPageOperatorImpl;
  activeWebContents: () => WebContents | undefined;
  showTab?: (tabId: string) => void;
  presentation: () => { locale: BrowserLocale; theme: "light" | "dark" };
  emitFillProgress: (
    records: BrowserFieldWriteRecord[],
    reviewing: boolean,
    left?: readonly OpenField[],
  ) => void;
  emitReviewDecision: (fillId: string, decision: FieldReviewDecision) => void;
  emitReviewComplete: (outcome: ReviewOutcome) => void;
  emitCaptchaDetected: (detection: CaptchaDetection) => void;
  /** After the overlay is gone and the page may be written again. Not after the user stopped the filling. */
  onReviewed?: (outcome: ReviewOutcome) => void;
}

/**
 * B4: 把 BrowserWindowManager 里跟审核/验证码相关的编排抽成协调器，
 * 避免 manager 类膨胀超过 250 行。这里只组合 Poller/Detector 与
 * BrowserPageOperatorImpl 的接口，不直接持有 BrowserWindow。
 */
export class BrowserReviewOrchestrator {
  readonly #overlay = new BrowserOverlayPoller();
  readonly #captcha = new BrowserCaptchaDetector();
  /** The next review is there because the user stopped the filling. */
  #stopping = false;
  /** Stopped before anything was on the list; a field may still have been on its way into the page. */
  #owed = false;

  public constructor(private readonly deps: ReviewOrchestratorDeps) {}

  public dispose(): void {
    void this.#overlay.stop("cancel");
    this.#captcha.stop();
  }

  /** BrowserPageOperator.enterReview 触发；此处只做副作用。 */
  public async startReview(
    records: BrowserFieldWriteRecord[], openFields: readonly OpenField[] = [],
  ): Promise<void> {
    const stopped = this.#stopping;
    this.#stopping = false;
    const { operator } = this.deps;
    const contents = this.deps.activeWebContents();
    if (!contents) throw new Error("无活跃标签，无法启动审核");
    this.deps.emitFillProgress(records, true, openFields);
    await this.#overlay.start(contents, records, { ...this.deps.presentation(), openFields }, {
      formLeft: () => operator.fillConsent?.mayBeGone() ?? false,
      onDecision: (fillId, decision) =>
        this.deps.emitReviewDecision(fillId, decision),
      onComplete: (outcome) => {
        this.#finish(outcome);
        if (!stopped) this.deps.onReviewed?.(withLeft(openFields, outcome));
      },
      onError: (message) => {
        this.#finish(abortedOutcome());
        console.warn("[browser-overlay] poller error:", message);
      },
      // 标签/窗口关闭、写权限收回、宿主清理：没有审核结果，也必须让卡片退出审核态。
      onCancel: () => this.#finish(abortedOutcome()),
    });
  }

  #finish(outcome: ReviewOutcome): void {
    this.deps.operator.exitReview();
    this.deps.emitReviewComplete(outcome);
    this.deps.emitFillProgress([], false);
    this.deps.operator.endOneFill?.();
  }

  /**
   * B4: 用户点「中止填写」→ 已写入的字段不能绕过审核，强制进入 Overlay。
   * 若已在 reviewing 中直接忽略；无写入记录时也无事可做。
   */
  public abortFill(): void {
    const { operator } = this.deps;
    if (this.#overlay.isActive() || operator.isReviewing()) return;
    const records = operator.getFillLog();
    // The list of what is still open only helps; a slow page is reviewed without it. Read before the stop, which ends reading too.
    const open = records.length ? Promise.race([operator.readOpenFields(), delay(READ_OPEN_MS, [])]).catch(() => []) : [];
    // From here on nothing more is written, also when there is nothing to check yet.
    operator.fillConsent?.stop();
    this.#owed = records.length === 0;
    if (this.#owed) return;
    // 用户可能正看着别的标签页；Overlay 只有在写入所在的页面上才能逐项撤回。
    const tabId = operator.grantedTabId();
    if (tabId) this.deps.showTab?.(tabId);
    this.#stopping = true;
    try {
      operator.enterReview(open);
      this.deps.emitFillProgress(records, true);
    } catch {
      this.#stopping = false; // 已 reviewing 或 fillLog 为空
    }
  }

  /** A field that was being written when the user stopped is in the page now, so it is checked as well. */
  public written(): void {
    if (this.#owed && this.deps.operator.fillConsent?.refusal()) this.abortFill();
  }

  public startCaptchaProbe(): void {
    const contents = this.deps.activeWebContents();
    if (!contents) return;
    this.#captcha.start(contents, {
      onDetected: (detection) => this.deps.emitCaptchaDetected(detection),
    });
  }

  public stopCaptchaProbe(): void {
    this.#captcha.stop();
  }

  public stopOverlay(): void {
    void this.#overlay.stop("cancel");
  }
}

/** Rejected answers are the user's to give as well. */
function withLeft(open: readonly OpenField[], outcome: ReviewOutcome): ReviewOutcome {
  const names = open.filter(({ reason }) => !reason || reason === "missed" || reason === "decide" || reason === "kept")
    .map(({ label }) => label.slice(0, 40));
  const count = names.length + outcome.rejectedCount;
  return count ? { ...outcome, left: { count, names } } : outcome;
}

/** 未经用户逐项决定就结束的审核（出错或被叫停）：不声称任何字段被接受。 */
function abortedOutcome(): ReviewOutcome {
  return { action: "mixed", acceptedCount: 0, rejectedCount: 0 };
}
