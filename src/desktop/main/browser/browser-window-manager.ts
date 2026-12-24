import type { WebContents } from "electron";
import type { BrowserAppRequest, BrowserLocale, BrowserOpenInput, BrowserPageHandoffView, BrowserState } from "../../shared/types.js";
import type { BrowserPageOperator, PageSnapshot } from "../../../browser/types.js";
import type { PageLink } from "../../../jd/page/open-page.js";
import type { BrowserAgentController } from "../../../browser/agent-control-types.js";
import { readPageSnapshot } from "./browser-content-reader.js";
import type { JobOfPages, SavedJobOfPage } from "./browser-current-job.js";
import { BrowserFormGuide } from "./browser-form-guide.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { openPageMenu } from "./browser-page-menu.js";
import { readPageLinks } from "./browser-page-links.js";
import { createPageOperation, type BrowserPageOperation } from "./browser-page-operation.js";
import { BrowserTabManager } from "./browser-tab-manager.js";
import { BrowserAgentControllerImpl } from "./browser-agent-controller.js";
import { BrowserAgentStatusBridge } from "./browser-agent-status-bridge.js";
import { BrowserPermissionStatusBridge } from "./browser-permission-status-bridge.js";
import { BrowserWindowPresentation } from "./browser-window-presentation.js";
import { BrowserWindowHost } from "./browser-window-host.js";
import { browserHomeTaskSnapshot } from "./browser-home-page.js";
import { browserPageHandoff } from "../../../browser/browser-page-handoff.js";
import { IDLE_BROWSER_STATE, type BrowserWindowEmitters } from "./browser-window-state.js";
export type { BrowserWindowEmitters } from "./browser-window-state.js";
type PendingOpen = { url: string; displayUrl: string | undefined; hostInternal: boolean };
export class BrowserWindowManager {
  /** 外壳就绪前打开的链接按顺序排队（快速双击两个链接不能丢掉第一个）。 */
  #pending: PendingOpen[] = [];
  #pendingDisplayUrl: string | undefined;
  #shellReady = false;
  readonly #emitters: BrowserWindowEmitters;
  readonly #page: BrowserPageOperation;
  readonly #agentController: BrowserAgentControllerImpl;
  readonly #agentStatus = new BrowserAgentStatusBridge(() =>
    this.#agentProjectionChanged());
  readonly #permissionStatus: BrowserPermissionStatusBridge;
  readonly #presentation = new BrowserWindowPresentation(() => {
    this.#host.tabs?.refreshInternalPresentation(); this.pushState(); });
  readonly #host: BrowserWindowHost;
  readonly #forms: BrowserFormGuide;
  #jobOfPages: JobOfPages = async () => undefined;
  public constructor(emitters: BrowserWindowEmitters) {
    this.#emitters = emitters;
    this.#permissionStatus = new BrowserPermissionStatusBridge(() => this.pushState());
    this.#host = new BrowserWindowHost(
      this.#presentation,
      () => this.pushState(),
      () => this.#windowClosed(),
      () => browserHomeTaskSnapshot(this.#agentStatus.get()),
      () => this.openAgentTask(),
    );
    this.#forms = new BrowserFormGuide({
      page: () => this.#webPage(),
      read: readFormPage,
      goOn: (intent) => { void this.#handOver(intent); },
      changed: () => this.pushState(),
    });
    this.#page = createPageOperation(this.#host, this.#presentation, emitters, (outcome) => { void this.#forms.reviewFinished(outcome); });
    this.#agentController = new BrowserAgentControllerImpl({
      tabs: () => this.#host.tabs,
      activeContext: () => this.#page.resolveActive(),
      requireControlAccess: () => this.#requireControlAccess(),
      readPage: (context) => readPageSnapshot(context.webContents),
      onDownloadsChanged: () => this.pushState(),
    });
  }
  /** B3: 暴露操作接口给 Agent 工具链（经 IPC 桥接注入 runtime）。 */
  public get pageOperator(): BrowserPageOperator {
    return this.#page.operator;
  }
  public get agentController(): BrowserAgentController {
    return this.#agentController;
  }
  public get agentStatus(): BrowserAgentStatusBridge { return this.#agentStatus; }
  public openAgentTask(): void {
    const taskId = this.#agentStatus.taskId();
    if (taskId) this.#emitters.openAgentTask(taskId);
  }
  public openPageInApp(intent: "context" | "analyze_jd" = "context"): void {
    const tab = this.#host.tabs?.activeTab()?.getState();
    const page = tab ? browserPageHandoff(tab) : null;
    if (page) this.#emitters.openPageInApp({ ...page, intent });
  }
  /** Where the saved jobs are looked up; they belong to the user who is signed in on this computer. */
  public setJobLookup(lookup: JobOfPages): void { this.#jobOfPages = lookup; }
  public get forms(): BrowserFormGuide { return this.#forms; }
  public fillPageForm(): void {
    this.#forms.begin();
    void this.#handOver("fill_form");
  }
  /** The saved job of the open page, found by the pages that led to it. */
  public async jobOfPage(): Promise<{ page: BrowserPageHandoffView; job: SavedJobOfPage | undefined } | undefined> {
    const tab = this.#host.tabs?.activeTab();
    const page = tab && browserPageHandoff(tab.getState());
    if (!tab || !page) return undefined;
    return { page, job: await this.#jobOfPages(this.#host.tabs?.trail(tab.id) ?? []).catch(() => undefined) };
  }
  async #handOver(intent: "fill_form" | "press_next" | "next_page"): Promise<void> {
    const found = await this.jobOfPage();
    if (!found) return;
    const { page, job } = found;
    this.#emitters.openPageInApp({ ...page, intent, ...(job ? { job: {
      title: job.title, company: job.company, ...(job.resume ? { resumeTitle: job.resume.title } : {}),
    } } : {}) }, intent === "fill_form" || !this.#page.operator.checkWriteAccess().ok);
  }
  #webPage(): { tabId: string; contents: WebContents } | undefined {
    const tab = this.#host.tabs?.activeTab();
    const contents = tab?.view.webContents;
    if (!contents || contents.isDestroyed() || this.#agentStatus.taskId() || !/^https?:/u.test(contents.getURL())) return undefined;
    return { tabId: tab.id, contents };
  }
  public openPageMenu(): void { openPageMenu(this); }
  /** The page as the user sees it now, for keeping its jobs. Nothing on it is changed. */
  public async readOpenPage(): Promise<{ snapshot: PageSnapshot; links: PageLink[] }> {
    const { webContents } = this.#page.resolveActive();
    return { snapshot: await readPageSnapshot(webContents), links: await readPageLinks(webContents) };
  }
  public requestInApp(request: BrowserAppRequest): void { this.#emitters.requestInApp(request); }
  public open(input?: BrowserOpenInput, hostInternal = false): BrowserState {
    const presentationChanged = this.#presentation.apply(input);
    const url = input?.url?.trim();
    const request = url ? { url, displayUrl: this.#pendingDisplayUrl, hostInternal } : undefined;
    this.#pendingDisplayUrl = undefined;
    if (!this.#host.isOpen) {
      this.#pending = request ? [request] : [];
      this.#shellReady = false;
      this.#host.open();
      return this.getState();
    }
    this.#host.focus();
    if (presentationChanged) this.#host.tabs?.refreshInternalPresentation();
    const kept = input?.tabId ? this.#host.tabs?.tab(input.tabId) : undefined;
    if (kept) this.#host.tabs?.select(kept.id);
    else if (request && !this.#shellReady) this.#pending.push(request);
    else if (request) this.#host.tabs?.newTab(request.url, request.displayUrl, hostInternal);
    this.pushState();
    return this.getState();
  }
  public openOnboardingDemo(url: string, theme: "light" | "dark"): BrowserState {
    this.#pendingDisplayUrl = "coolto://onboarding/example-application";
    return this.open({ url, theme }, true);
  }
  public close(): void { this.#host.close(); }
  public navigate(url: string): void {
    this.#host.requireTabs().activeTab()?.navigate(url);
  }
  public goBack(): void {
    this.#host.requireTabs().activeTab()?.goBack();
  }
  public goForward(): void {
    this.#host.requireTabs().activeTab()?.goForward();
  }
  public reload(): void {
    this.#host.requireTabs().activeTab()?.reload();
  }
  public stopLoading(): void { this.#host.tabs?.stopLoading(); }
  public revealDownload(id: string): void { this.#agentController.revealDownload(id); }
  public cancelDownload(id: string): void { this.#agentController.cancelDownload(id); }
  public dismissDownload(id: string): void {
    this.#agentController.dismissDownload(id);
    if (!this.#agentController.downloadSnapshot().length) this.#host.closeDownloadPopover();
  }

  public toggleDownloadPopover(): void {
    if (this.#agentController.downloadSnapshot().length === 0) return;
    this.#host.toggleDownloadPopover();
  }

  public dismissPermissionNotice(): void {
    this.#permissionStatus.dismiss();
    this.pushState();
  }

  public minimize(): void {
    this.#host.minimize();
  }
  public toggleMaximize(): void {
    this.#host.toggleMaximize();
  }
  public get tabs(): BrowserTabManager | undefined {
    return this.#host.tabs;
  }
  public get shellCommands(): BrowserWindowHost { return this.#host; }
  public shellWebContents(): WebContents | undefined {
    return this.#host.shellWebContents();
  }
  public getState(): BrowserState {
    return this.#host.getState();
  }

  #requireControlAccess(): void {
    const check = this.#page.operator.checkWriteAccess();
    if (!check.ok) throw new Error(check.message);
  }

  public pushState(): void {
    if (this.#page.originTracker.sync(this.#host.tabs)) this.#page.operator.contextChanged();
    const state = this.getState();
    this.#emitters.emitState(state);
    if (this.#host.tabs) this.#emitters.emitShellState({ ...this.#host.shellState(
      this.#agentStatus.get(), this.#agentController.downloadSnapshot(),
      this.#permissionStatus.get(state.currentUrl),
    ), pageForm: this.#forms.view() });
  }

  /**
   * B4: 用户点「中止填写」→ 转入 Overlay 让用户逐字段决定，
   * 已写入字段不能绕过审核直接生效。
   */
  public abortFill(): void { this.#page.review.abortFill(); }

  public dispose(): void {
    this.#permissionStatus.dispose();
    this.#forms.stop();
    this.#page.review.dispose();
    this.#agentController.dispose();
    this.#host.dispose();
  }

  /** chrome renderer 就绪后调用：无标签时建首个标签，再按打开顺序补开排队的链接。 */
  public onShellReady(locale?: BrowserLocale): void {
    if (this.#presentation.setLocale(locale)) this.#host.tabs?.refreshInternalPresentation();
    const tabs = this.#host.tabs;
    if (tabs) {
      const queued = this.#pending.splice(0);
      const first = queued[0];
      if (this.#host.ensureFirstTab(first?.url, first?.displayUrl, first?.hostInternal)) {
        queued.shift();
      }
      for (const next of queued) tabs.newTab(next.url, next.displayUrl, next.hostInternal);
      this.#shellReady = true;
      this.#forms.start();
    }
    this.pushState();
  }
  /** 窗口关闭会销毁全部标签：写权限与进行中的审核随之结束，聊天侧卡片不能卡在审核态。 */
  #windowClosed(): void {
    this.#pending = [];
    this.#shellReady = false;
    this.#forms.stop();
    this.#page.operator.revokeWriteAccess("browser-closed");
    this.#emitters.emitState({ ...IDLE_BROWSER_STATE });
  }
  #agentProjectionChanged(): void {
    this.#host.tabs?.refreshHomeTask();
    this.pushState();
  }
}
