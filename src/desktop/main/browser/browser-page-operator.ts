import type { WebContents } from "electron";
import type {
  BrowserFieldWriteRecord,
  BrowserPageOperator,
  FieldWriteOutcome,
  FileUploadOutcome,
  FormElementSummary,
  OpenField,
  PageObservationNotes,
  WriteAccessCheck,
} from "../../../browser/types.js";
import { evaluateClickTarget } from "./browser-click-guards.js";
import {
  fillPageField,
  performPageClick,
  readClickTargetHint,
  readRawSummaries,
  scrollPageToElement,
  selectPageOption,
  setPageChecked,
  tagPageElements,
  type WriteFieldMeta,
} from "./browser-content-writer.js";
import { readBrowserFrameSummary, type BrowserFrameSummary } from "./browser-frame-summary.js";
import { assertNotUserOnlyField } from "./browser-user-only-fields.js";
import { BrowserWriteAccessGate } from "./browser-write-access-gate.js";
import { readFileFieldLabel, uploadPageFile } from "./browser-page-file-upload.js";
import { BrowserChoiceWatcher } from "./browser-choice-watcher.js";
import { BrowserFillLog } from "./browser-fill-log.js";
import {
  readCheckableState, readExactFieldValue, readLiveFieldValues, type LiveFieldValue,
} from "./browser-live-values.js";
import { observationNotes, openFieldsOf } from "./browser-open-fields.js";
import { BrowserPageAccessState } from "./browser-page-access-state.js";
import type {
  ActiveTabContext, ActiveTabResolver, FilePicker, ReviewStarter, WriteAccessLifecycle,
} from "./browser-page-operator-ports.js";

export type * from "./browser-page-operator-ports.js";

export class BrowserPageOperatorImpl implements BrowserPageOperator {
  readonly #accessState: BrowserPageAccessState;
  readonly #fillLog = new BrowserFillLog();
  readonly #choices = new BrowserChoiceWatcher();
  /** The grant can move to another tab while the user is still reviewing this one. */
  #reviewedTabId: string | null = null;
  public constructor(
    private readonly gate: BrowserWriteAccessGate,
    private readonly activeTab: ActiveTabResolver,
    private readonly reviewStarter: ReviewStarter,
    private readonly lifecycle: WriteAccessLifecycle,
    private readonly filePicker: FilePicker,
  ) {
    this.#accessState = new BrowserPageAccessState(
      gate, () => this.#fillLog.clear(), lifecycle.onRevoked,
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
    this.gate.touch();
    return result;
  }
  public async fillField(fillId: string, value: string): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    const valueBefore = await readExactFieldValue(ctx.webContents, fillId);
    const meta = await fillPageField(ctx.webContents, fillId, value, this.#entryCheck(ctx));
    return this.#written(fillId, meta, ctx, valueBefore);
  }

  public async selectOption(fillId: string, value: string): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    const valueBefore = await readExactFieldValue(ctx.webContents, fillId);
    const meta = await selectPageOption(ctx.webContents, fillId, value, this.#entryCheck(ctx));
    return this.#written(fillId, meta, ctx, valueBefore);
  }

  public async setChecked(fillId: string, checked: boolean): Promise<FieldWriteOutcome> {
    const ctx = await this.#requireWritableField(fillId);
    return this.#written(fillId, await setPageChecked(ctx.webContents, fillId, checked), ctx, null);
  }

  /** What a list or calendar shows is judged like every click before it is pressed. */
  #entryCheck(ctx: ActiveTabContext): (entryId: string) => Promise<void> {
    return async (entryId) => {
      await assertNotUserOnlyField(ctx.webContents, entryId);
      await this.#assertClickable(ctx, entryId);
      this.#requireGranted();
    };
  }

  #written(
    fillId: string, meta: WriteFieldMeta, ctx: ActiveTabContext, exactBefore: string | null,
  ): FieldWriteOutcome {
    const { elementType, label, valueBefore, valueAfter, problem, newFields, waiting } = meta;
    this.#fillLog.record(fillId, {
      elementType, label, valueAfter,
      valueBefore: elementType === "choice" ? valueBefore : exactBefore ?? valueBefore,
    }, ctx.tabId);
    this.gate.touch();
    return { label, shown: valueAfter, problem, newFields, ...(waiting ? { waiting } : {}) };
  }

  async #assertClickable(ctx: ActiveTabContext, fillId: string): Promise<void> {
    const hint = await readClickTargetHint(ctx.webContents, fillId);
    if (!hint) throw new Error("目标元素不存在（element_not_found）");
    const guard = evaluateClickTarget(hint, ctx.origin);
    if (!guard.allow) {
      throw new Error(
        guard.reason ??
          "该按钮疑似提交/发送控件，Agent 禁止点击；请让用户手动完成提交",
      );
    }
  }

  public async clickElement(fillId: string): Promise<{ openedTabIds: string[] }> {
    const ctx = await this.#requireWritableField(fillId);
    await this.#assertClickable(ctx, fillId);
    const before = new Set(this.activeTab.openTabIds?.() ?? []);
    const picked = await this.#choices.around(ctx.webContents, ctx.tabId, fillId,
      () => performPageClick(ctx.webContents, fillId));
    if (picked) this.#fillLog.record(picked.fillId, picked.meta, ctx.tabId);
    this.gate.touch();
    return { openedTabIds: (this.activeTab.openTabIds?.() ?? []).filter((id) => !before.has(id)) };
  }

  public async scrollTo(fillId: string): Promise<void> {
    const ctx = this.#requireGranted();
    await scrollPageToElement(ctx.webContents, fillId);
    this.gate.touch();
  }

  public async uploadFile(fillId: string, registeredPaths?: readonly string[]):
  Promise<FileUploadOutcome> {
    const ctx = this.#requireGranted();
    const { outcome, record } = await uploadPageFile(ctx, fillId, this.filePicker, registeredPaths);
    if (record) {
      this.#fillLog.record(fillId, record, ctx.tabId);
      this.gate.touch();
    }
    return outcome;
  }
  public readFileFieldLabel(fillId: string): Promise<string> {
    return readFileFieldLabel(this.activeTab.resolve().webContents, fillId);
  }
  public async readFrameSummary(): Promise<BrowserFrameSummary> {
    return readBrowserFrameSummary(this.activeTab.resolve());
  }
  public async readObservationNotes(): Promise<PageObservationNotes> {
    return observationNotes(this.activeTab.resolve().webContents);
  }
  public async readOpenFields(): Promise<OpenField[]> {
    return openFieldsOf(await readRawSummaries(this.#requireGranted().webContents));
  }
  public readCheckableState(fillId: string): Promise<boolean | null> {
    return readCheckableState(this.activeTab.resolve().webContents, fillId);
  }
  public readLiveFieldValues(): Promise<LiveFieldValue[]> {
    return readLiveFieldValues(this.activeTab.resolve().webContents);
  }
  public isReviewing(): boolean {
    return this.gate.isReviewing();
  }

  /** 只含获得写权限的标签页上的写入；其他标签页的写入留待各自审核。 */
  public getFillLog(): BrowserFieldWriteRecord[] {
    return this.#fillLog.list(this.grantedTabId());
  }
  public grantedTabId(): string | null { return this.gate.snapshot().tabId; }
  public enterReview(openFields: readonly OpenField[] = []): void {
    const snapshot = this.getFillLog();
    if (snapshot.length === 0) {
      throw new Error("fillLog 为空，无法进入审核阶段");
    }
    this.#reviewedTabId = this.grantedTabId();
    this.gate.setReviewing(true);
    this.#accessState.changed();
    void this.reviewStarter.start(snapshot, openFields).catch(() => {
      // 注入失败时回滚 reviewing 位，让 Agent 有机会重试。
      this.gate.setReviewing(false);
      this.#accessState.changed();
    });
  }

  public exitReview(): void {
    this.gate.setReviewing(false);
    this.#fillLog.clear(this.#reviewedTabId);
    this.#accessState.changed();
  }

  #requireGranted(): ActiveTabContext {
    const ctx = this.activeTab.resolve();
    const check = this.#accessState.check(ctx.tabId, ctx.origin);
    if (!check.ok) throw new Error(check.message);
    return ctx;
  }

  /** Also refuses fields only the user may answer; re-checks access after reading the page. */
  async #requireWritableField(fillId: string): Promise<ActiveTabContext> {
    const { tabId, webContents } = this.#requireGranted();
    await assertNotUserOnlyField(webContents, fillId);
    const current = this.#requireGranted();
    if (current.tabId !== tabId) throw new Error("活跃标签页已变化，请重新观察");
    return current;
  }
}
