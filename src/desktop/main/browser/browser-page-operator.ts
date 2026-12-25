import type { WebContents } from "electron";
import type {
  BrowserFieldKind,
  BrowserFieldWriteRecord,
  BrowserPageOperator,
  FieldWriteOutcome,
  FileUploadOutcome,
  FormElementSummary,
  OpenField,
  PageObservationNotes,
  WriteAccessCheck,
} from "../../../browser/types.js";
import { readRawSummaries, scrollPageToElement, tagPageElements } from "./browser-content-writer.js";
import { assertNotUserOnlyField } from "./browser-user-only-fields.js";
import { BrowserWriteAccessGate } from "./browser-write-access-gate.js";
import { BrowserPageClick, urlOf, type PageClickOutcome } from "./browser-page-click.js";
import { readFileFieldLabel } from "./browser-file-label.js";
import { sendGuardOf } from "./browser-send-guard.js";
import { uploadPageFile } from "./browser-page-file-upload.js";
import { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { BrowserFillLog } from "./browser-fill-log.js";
import type { BrowserFillConsent } from "./browser-fill-consent.js";
import { clickAsStep, createFillConsent } from "./browser-fill-consent-host.js";
import { BrowserMissedFields } from "./browser-missed-fields.js";
import { readFieldKind } from "./browser-field-kind.js";
import { BrowserFieldNames } from "./browser-field-state.js";
import { observationNotes, openFieldsOf } from "./browser-open-fields.js";
import { BrowserPageAccessState } from "./browser-page-access-state.js";
import { BrowserPageWrites } from "./browser-page-writes.js";
import { changedAnswers } from "./browser-written-check.js";
import { writeTargetOf } from "./browser-write-target.js";
import type {
  ActiveTabContext, ActiveTabResolver, FilePicker, ReviewStarter, WriteAccessLifecycle,
} from "./browser-page-operator-ports.js";

export type * from "./browser-page-operator-ports.js";

export class BrowserPageOperatorImpl implements BrowserPageOperator {
  readonly #accessState: BrowserPageAccessState;
  readonly #fillLog = new BrowserFillLog();
  readonly #clicks: BrowserPageClick;
  readonly #missed = new BrowserMissedFields();
  readonly #names = new BrowserFieldNames();
  readonly #writes: BrowserPageWrites;
  /** The permission that comes with the user's click on "fill in this form". */
  public readonly fillConsent: BrowserFillConsent;
  /** The grant can move to another tab while the user is still reviewing this one. */
  #reviewedTabId: string | null = null;
  /** The tab that was written last: its fields can still be shown after the review. */
  #filledTabId: string | null = null;
  public constructor(
    private readonly gate: BrowserWriteAccessGate,
    private readonly activeTab: ActiveTabResolver,
    private readonly reviewStarter: ReviewStarter,
    private readonly lifecycle: WriteAccessLifecycle,
    private readonly filePicker: FilePicker,
  ) {
    this.#clicks = new BrowserPageClick(activeTab, new BrowserChoiceWatcher(), this.#fillLog, {
      onNextLeft: () => lifecycle.onNextLeft?.(), questionOf: (fillId) => this.#names.questionOf(fillId), isAnswered: (ctx, fillId) => this.#missed.isAnswered(ctx.tabId, fillId),
      onLeftToUser: (ctx, button) => lifecycle.onLeftToUser?.(ctx, button.answers ? this.#missed.left(ctx.tabId, button) : button) ?? false,
    });
    this.#writes = new BrowserPageWrites({
      clicks: this.#clicks, fillLog: this.#fillLog, missed: this.#missed, names: this.#names,
      requireGranted: () => this.#requireGranted(), oneFill: () => gate.snapshot().oneFill === true, requireField: (fillId) => this.#requireWritableField(fillId),
      onWritten: (tabId) => {
        this.#filledTabId = tabId;
        this.gate.touch();
        this.lifecycle.onWritten?.();
      },
    });
    this.#accessState = new BrowserPageAccessState(
      gate, () => { this.#fillLog.clear(); this.#missed.clear(); }, lifecycle.onRevoked,
    );
    this.fillConsent = createFillConsent({
      gate, activeTab, lifecycle, fillLog: this.#fillLog, unchecked: () => this.getFillLog(),
      review: () => { if (this.getFillLog().length && !gate.isReviewing()) this.enterReview(this.readOpenFields().catch(() => [])); },
      accessChanged: () => this.#accessState.changed(), end: (cause) => this.#end(cause),
    });
  }
  public isWriteAccessGranted(): boolean {
    return this.#accessState.isGranted() && !this.gate.isEnded();
  }
  public subscribeState(listener: () => void): () => void {
    return this.#accessState.subscribe(listener);
  }
  public contextChanged(): void { this.#accessState.contextChanged(); }
  public grantWriteAccess(reason: string): void {
    try {
      const ctx = this.activeTab.resolve();
      this.gate.grant(reason, ctx.tabId, ctx.origin);
    } catch {
      // 若浏览器未打开或无活跃标签，仍标记为已授予但绑定 null 上下文；
      // 后续 check() 会因 tabId 不匹配而拒绝并给出明确提示。
      this.gate.grant(reason, null, null);
    }
    this.lifecycle.onGranted();
    this.#accessState.changed();
  }
  public revokeWriteAccess(cause: string): void {
    this.fillConsent.closed();
    this.#end(cause);
  }
  /** Writing ends, and what was written stays on the list to be checked. */
  public endWriteAccess(): void {
    this.gate.end(true);
    this.#accessState.changed();
  }
  /** After the user checked what one fill wrote: nothing is left to write to. */
  public endOneFill(): void {
    if (this.gate.snapshot().oneFill) this.#end("one-fill-done");
  }
  #end(cause: string): void {
    this.gate.revoke(cause);
    this.#fillLog.clear();
    this.#missed.clear();
    this.lifecycle.onRevoked();
    this.#accessState.changed();
  }
  /** `leaves`: for opening, leaving or downloading a page, which filling in a form does not include. */
  public checkWriteAccess(leaves = false): WriteAccessCheck {
    try {
      return this.#check(this.activeTab.resolve(), leaves);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "浏览器未打开或无活跃标签" };
    }
  }
  #check({ tabId, origin, webContents }: ActiveTabContext, leaves = false): WriteAccessCheck {
    this.fillConsent.follow(tabId, urlOf(webContents));
    const message = this.fillConsent.refusal(leaves);
    return message ? { ok: false, message } : this.#accessState.check(tabId, origin);
  }
  public activeWriteTarget(): { tabId: string; origin: string | null; title?: string } | null { return writeTargetOf(this.activeTab); }
  public async tagElements(preferredText?: string): Promise<FormElementSummary[]> {
    const ctx = this.#requireGranted();
    // Looking for the fields scrolls the page, and some pages act on what comes into view.
    await sendGuardOf(ctx.webContents).armToRead();
    const result = await tagPageElements(ctx.webContents, ctx.origin, preferredText);
    this.#names.note(result);
    this.gate.touch();
    return result;
  }
  public fieldKind(fillId: string): Promise<BrowserFieldKind> { return readFieldKind(this.#requireGranted().webContents, fillId); }
  public async fillField(fillId: string, value: string): Promise<FieldWriteOutcome> { return this.#writes.fill(fillId, value); }
  public async selectOption(fillId: string, value: string): Promise<FieldWriteOutcome> { return this.#writes.select(fillId, value); }
  public async setChecked(fillId: string, checked: boolean): Promise<FieldWriteOutcome> { return this.#writes.check(fillId, checked); }
  public takeBack(fillId: string): Promise<void> { return this.#writes.takeBack(fillId); }

  public async clickElement(fillId: string): Promise<PageClickOutcome> {
    const { ctx } = await this.#requireWritableField(fillId, "click");
    const outcome = await clickAsStep(this.fillConsent, ctx, () => this.#clicks.click(ctx, fillId));
    this.gate.touch();
    return outcome;
  }

  public async scrollTo(fillId: string): Promise<void> {
    const ctx = this.#requireGranted();
    // Some pages act on what comes into view.
    await sendGuardOf(ctx.webContents).armToRead();
    await scrollPageToElement(ctx.webContents, fillId);
    this.gate.touch();
  }

  public async uploadFile(fillId: string, registeredPaths?: readonly string[]):
  Promise<FileUploadOutcome> {
    const ctx = this.#requireGranted();
    if (!registeredPaths && this.gate.snapshot().oneFill) {
      throw new Error("点「帮我填这张表」不包含上传。简历请用 browser_upload_library_resume（会另外请用户确认）；其他文件请用户自己在网页上选。");
    }
    return uploadPageFile(ctx, fillId, this.filePicker, registeredPaths, {
      mayWait: () => this.isWriteAccessGranted(),
      onUploaded: (record) => {
        this.#fillLog.record(fillId, record, ctx.tabId, urlOf(ctx.webContents));
        this.gate.touch();
        this.lifecycle.onWritten?.();
      },
    });
  }
  public readFileFieldLabel(fillId: string): Promise<string> {
    return readFileFieldLabel(this.activeTab.resolve().webContents, fillId);
  }
  public async readObservationNotes(): Promise<PageObservationNotes> {
    return observationNotes(this.activeTab.resolve().webContents);
  }
  public async readOpenFields(): Promise<OpenField[]> {
    const { tabId, webContents } = this.#requireGranted();
    await sendGuardOf(webContents).armToRead();
    const fields = await readRawSummaries(webContents);
    this.#missed.compare(tabId, fields);
    const changed = changedAnswers(this.#fillLog.list(tabId), fields);
    for (const { fillId, shown } of changed) this.#fillLog.nowShows(fillId, shown, tabId);
    return [...changed, ...openFieldsOf(fields)];
  }
  public isReviewing(): boolean {
    return this.gate.isReviewing();
  }

  /** 只含获得写权限的标签页上的写入；其他标签页的写入留待各自审核。 */
  public getFillLog(): BrowserFieldWriteRecord[] {
    return this.#fillLog.list(this.grantedTabId());
  }
  public filledTabId(): string | null { return this.#filledTabId; }
  public grantedTabId(): string | null { return this.gate.snapshot().tabId; }
  /** Writing ends at once, also while the open questions are still being read. */
  public enterReview(openFields: readonly OpenField[] | Promise<readonly OpenField[]> = []): void {
    if (this.getFillLog().length === 0) throw new Error("fillLog 为空，无法进入审核阶段");
    const tabId = this.#reviewedTabId = this.grantedTabId();
    this.gate.setReviewing(true);
    this.fillConsent.reviewStarted();
    this.lifecycle.onReview?.(tabId);
    this.#accessState.changed();
    const start = async (open: readonly OpenField[]): Promise<void> => {
      // What is on its way into the page when the user stops has to be checked too.
      const writing = this.#writes.settled();
      if (writing) await writing;
      if (this.gate.isReviewing()) await this.reviewStarter.start(this.#fillLog.list(tabId), this.#missed.addTo(open, tabId));
    };
    void (openFields instanceof Promise ? openFields.then(start) : start(openFields)).catch(() => {
      // 注入失败时回滚 reviewing 位，让 Agent 有机会重试。
      this.gate.setReviewing(false);
      this.#accessState.changed();
    });
  }

  public exitReview(): void {
    this.gate.setReviewing(false);
    this.#fillLog.clear(this.#reviewedTabId);
    this.#missed.clear(this.#reviewedTabId);
    this.#accessState.changed();
  }

  #requireGranted(): ActiveTabContext {
    const ctx = this.activeTab.resolve();
    const check = this.#check(ctx);
    if (!check.ok) throw new Error(check.message);
    return ctx;
  }

  /** Also refuses fields only the user may answer; re-checks access after reading the page. */
  async #requireWritableField(fillId: string, use: "write" | "click" = "write"): Promise<{ ctx: ActiveTabContext; label?: string | undefined }> {
    const { tabId, origin, webContents } = this.#requireGranted();
    await assertNotUserOnlyField(webContents, fillId);
    const label = await this.#names.assertUnchanged(webContents, fillId, { origin, use });
    const ctx = this.#requireGranted();
    if (ctx.tabId !== tabId) throw new Error("活跃标签页已变化，请重新观察");
    return { ctx, label };
  }
}
