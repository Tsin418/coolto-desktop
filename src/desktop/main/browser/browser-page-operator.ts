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
import {
  fillPageField,
  readRawSummaries,
  scrollPageToElement,
  selectPageOption,
  setPageChecked,
  tagPageElements,
  type WriteFieldMeta,
} from "./browser-content-writer.js";
import { assertNotUserOnlyField } from "./browser-user-only-fields.js";
import { BrowserWriteAccessGate } from "./browser-write-access-gate.js";
import { BrowserPageClick, urlOf, type PageClickOutcome } from "./browser-page-click.js";
import { readFileFieldLabel } from "./browser-file-label.js";
import { uploadPageFile } from "./browser-page-file-upload.js";
import { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { BrowserFillLog } from "./browser-fill-log.js";
import { BrowserMissedFields } from "./browser-missed-fields.js";
import { readFieldKind } from "./browser-field-kind.js";
import { BrowserFieldNames } from "./browser-field-state.js";
import { readExactFieldValue } from "./browser-live-values.js";
import { observationNotes, openFieldsOf } from "./browser-open-fields.js";
import { BrowserPageAccessState } from "./browser-page-access-state.js";
import { changedAnswers } from "./browser-written-check.js";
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
    this.#clicks = new BrowserPageClick(activeTab, new BrowserChoiceWatcher(), this.#fillLog, lifecycle.onNextLeft);
    this.#accessState = new BrowserPageAccessState(
      gate, () => { this.#fillLog.clear(); this.#missed.clear(); }, lifecycle.onRevoked,
    );
  }
  public isWriteAccessGranted(): boolean {
    return this.#accessState.isGranted();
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
    this.gate.revoke(cause);
    this.#fillLog.clear();
    this.#missed.clear();
    this.lifecycle.onRevoked();
    this.#accessState.changed();
  }
  public checkWriteAccess(): WriteAccessCheck {
    try {
      const context = this.activeTab.resolve();
      return this.#accessState.check(context.tabId, context.origin);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "浏览器未打开或无活跃标签" };
    }
  }
  public activeWriteTarget(): { tabId: string; origin: string | null; title?: string } | null {
    try {
      const { tabId, origin, webContents } = this.activeTab.resolve();
      return { tabId, origin, title: webContents.getTitle?.() ?? "" };
    }
    catch { return null; }
  }
  public async tagElements(preferredText?: string): Promise<FormElementSummary[]> {
    const ctx = this.#requireGranted();
    const result = await tagPageElements(ctx.webContents, ctx.origin, preferredText);
    this.#names.note(result);
    this.gate.touch();
    return result;
  }
  public fieldKind(fillId: string): Promise<BrowserFieldKind> {
    return readFieldKind(this.#requireGranted().webContents, fillId);
  }
  public async fillField(fillId: string, value: string): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    const valueBefore = await readExactFieldValue(ctx.webContents, fillId);
    const meta = await this.#missed.watch(ctx, fillId, () => fillPageField(ctx.webContents, fillId, value, this.#entryCheck(ctx)));
    return this.#written(fillId, meta, ctx, valueBefore);
  }

  public async selectOption(fillId: string, value: string): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    const valueBefore = await readExactFieldValue(ctx.webContents, fillId);
    const meta = await this.#missed.watch(ctx, fillId, () => selectPageOption(ctx.webContents, fillId, value, this.#entryCheck(ctx)));
    return this.#written(fillId, meta, ctx, valueBefore);
  }

  public async setChecked(fillId: string, checked: boolean): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    // Any element can call itself a checkbox; this one is pressed like a button.
    await this.#clicks.assertAllowed(ctx, fillId);
    const meta = await this.#missed.watch(ctx, fillId, () => setPageChecked(ctx.webContents, fillId, checked));
    return this.#written(fillId, meta, ctx, null);
  }

  /** What a list or calendar shows is judged like every click before it is pressed. */
  #entryCheck(ctx: ActiveTabContext): (entryId: string) => Promise<void> {
    return async (entryId) => {
      await assertNotUserOnlyField(ctx.webContents, entryId);
      await this.#clicks.assertAllowed(ctx, entryId);
      this.#requireGranted();
    };
  }

  #written(
    fillId: string, meta: WriteFieldMeta, ctx: ActiveTabContext, exactBefore: string | null,
  ): FieldWriteOutcome {
    const { elementType, label, valueBefore, valueAfter, problem, newFields, waiting, offered } = meta;
    this.#filledTabId = ctx.tabId;
    this.#names.written(fillId);
    this.#fillLog.record(fillId, {
      elementType, label, valueAfter, ...(problem ? { problem } : {}),
      valueBefore: elementType === "choice" ? valueBefore : exactBefore ?? valueBefore,
    }, ctx.tabId, urlOf(ctx.webContents));
    this.gate.touch();
    this.lifecycle.onWritten?.();
    return { label, shown: valueAfter, problem, newFields, ...(waiting ? { waiting } : {}), ...(offered ? { offered } : {}) };
  }

  public async clickElement(fillId: string): Promise<PageClickOutcome> {
    const ctx = await this.#requireWritableField(fillId, "click");
    const outcome = await this.#clicks.click(ctx, fillId);
    this.gate.touch();
    return outcome;
  }

  public async scrollTo(fillId: string): Promise<void> {
    const ctx = this.#requireGranted();
    await scrollPageToElement(ctx.webContents, fillId);
    this.gate.touch();
  }

  public async uploadFile(fillId: string, registeredPaths?: readonly string[]):
  Promise<FileUploadOutcome> {
    const ctx = this.#requireGranted();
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
    this.#accessState.changed();
    const start = async (open: readonly OpenField[]): Promise<void> => {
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
    const check = this.#accessState.check(ctx.tabId, ctx.origin);
    if (!check.ok) throw new Error(check.message);
    return ctx;
  }

  /** Also refuses fields only the user may answer; re-checks access after reading the page. */
  async #requireWritableField(fillId: string, use: "write" | "click" = "write"): Promise<ActiveTabContext> {
    const { tabId, origin, webContents } = this.#requireGranted();
    await assertNotUserOnlyField(webContents, fillId);
    await this.#names.assertUnchanged(webContents, fillId, { origin, use });
    const current = this.#requireGranted();
    if (current.tabId !== tabId) throw new Error("活跃标签页已变化，请重新观察");
    return current;
  }
}
