import { randomUUID } from "node:crypto";

import {
  app, WebContentsView, type BrowserWindow, type Rectangle, type WebContents,
} from "electron";

import { browserNavigationFailureRecord } from "../../../browser/browser-tab-presentation.js";
import { BrowserTabFaviconState } from "../../../browser/browser-tab-favicon.js";
import { normalizeBrowserNavigationUrl } from "../../../browser/browser-navigation-url.js";
import type { BrowserLocale, BrowserLoadPhase, BrowserTabState } from "../../shared/types.js";
import { browserErrorUrl, isBrowserErrorUrl, isBrowserInternalUrl } from "./browser-error-page.js";
import type { HomeJob } from "./browser-home-jobs.js";
import {
  browserHomeUrl,
  browserHomeTaskKey,
  isBrowserHomeActionUrl,
  isBrowserHomeUrl,
  type BrowserHomeTaskSnapshot,
} from "./browser-home-page.js";
import type { BrowserPagePopup } from "./browser-popup-policy.js";
import { getBrowserSession } from "./browser-session.js";
import type { BrowserShortcutRouter } from "./browser-shortcut-router.js";
import { BrowserTabControls } from "./browser-tab-controls.js";
import { browserTabState } from "./browser-tab-state.js";
import type { BrowserZoomAction } from "./browser-tab-zoom.js";
import { buildBrowserUserAgent } from "./browser-user-agent.js";
import {
  browserInitialNavigationUrl,
  type BrowserInitialNavigationKind,
} from "./browser-initial-navigation.js";

export interface BrowserTabPresentationContext {
  locale: () => BrowserLocale;
  theme: () => "light" | "dark";
  homeTask: () => BrowserHomeTaskSnapshot | null; homeJobs?: () => readonly HomeJob[];
}

type BrowserFailureRecord = ReturnType<typeof browserNavigationFailureRecord>;

export class BrowserTab {
  readonly id = randomUUID();
  readonly view: WebContentsView;
  // Kept apart from `view.webContents`, which Electron clears once the page is destroyed.
  readonly #contents: WebContents;
  readonly #internalToken = randomUUID();
  #failed: BrowserFailureRecord | null = null;
  readonly #errorPages = new Map<string, BrowserFailureRecord>();
  readonly #favicon = new BrowserTabFaviconState();
  #loadPhase: BrowserLoadPhase = "idle";
  #homeTaskKey = "";
  #showingErrorPage = false;
  readonly #controls: BrowserTabControls;
  #displaySourceUrl: string | undefined;

  public constructor(
    private readonly onChange: () => void,
    onOpenUrl: (url: string, popup?: BrowserPagePopup) => void,
    private readonly presentation: BrowserTabPresentationContext,
    shortcutRouter: BrowserShortcutRouter,
    window: () => BrowserWindow | undefined,
    onOpenTask: () => void,
    private readonly displayUrl?: string,
  ) {
    this.view = new WebContentsView({
      webPreferences: {
        session: getBrowserSession(), contextIsolation: true,
        devTools: !app.isPackaged, nodeIntegration: false, sandbox: true,
      },
    });
    const contents = this.#contents = this.view.webContents;
    this.#controls = new BrowserTabControls({
      contents,
      internalToken: this.#internalToken,
      locale: presentation.locale,
      onChange,
      openUrl: onOpenUrl,
      shortcutRouter,
      window,
    });
    contents.setUserAgent(buildBrowserUserAgent({
      chromeVersion: process.versions.chrome, platform: process.platform,
    }));
    contents.on("will-navigate", (event, url) => {
      if (!isBrowserHomeUrl(contents.getURL(), this.#internalToken) ||
          !isBrowserHomeActionUrl(url, this.#internalToken)) return;
      event.preventDefault();
      onOpenTask();
    });
    contents.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      if (this.#showingErrorPage && isBrowserErrorUrl(details.url, this.#internalToken)) return;
      this.#showingErrorPage = false;
      this.#failed = null;
      this.#favicon.startNavigation(contents.getURL(), details.url);
      this.#controls.resetOnNavigation();
      this.#setPhase("starting");
    });
    contents.on("did-start-loading", () => {
      if (!this.#showingErrorPage) this.#setPhase("starting");
    });
    contents.on("did-navigate", (_event, url) => {
      this.#controls.onNavigation();
      if (!isBrowserErrorUrl(url, this.#internalToken)) return this.#setPhase("committed");
      // Back and Forward reach an error page again without a new failure, also from another one.
      this.#failed = this.#errorPages.get(url) ?? this.#failed;
      this.#showingErrorPage = this.#failed !== null;
      this.#setPhase("failed");
    });
    contents.on("did-navigate-in-page", this.onChange);
    contents.on("dom-ready", () => { if (!this.#showingErrorPage) this.#setPhase("dom-ready"); });
    contents.on("did-finish-load", () => {
      if (this.#showingErrorPage) return;
      this.#setPhase("complete");
      // What a new tab shows may have changed while its page was still on the way.
      this.refreshHomeTask();
    });
    contents.on("did-stop-loading", () => { if (!this.#showingErrorPage) this.#setPhase("complete"); });
    contents.on("page-title-updated", this.onChange);
    contents.on("page-favicon-updated", (_event, favicons) => {
      this.#favicon.update(contents.getURL(), favicons);
      this.onChange();
    });
    contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3 || isBrowserInternalUrl(url, this.#internalToken)) return;
      this.#showFailure(browserNavigationFailureRecord(code, description, url));
    });
    // A crashed renderer leaves a blank view; show the error page whose retry reloads the page.
    contents.on("render-process-gone", (_event, { exitCode, reason }) => {
      if (reason === "clean-exit" || contents.isDestroyed()) return;
      const url = contents.getURL();
      if (isBrowserInternalUrl(url, this.#internalToken)) this.refreshInternalPresentation();
      else this.#showFailure(browserNavigationFailureRecord(exitCode,
        `RENDERER_${reason.toUpperCase().replace(/-/gu, "_")}`, url));
    });
  }

  /** Fires once the page is gone for good, e.g. after it called `window.close()`. */
  public onDestroyed(listener: () => void): void {
    this.#contents.once("destroyed", listener);
  }

  public loadUrl(url?: string, kind: BrowserInitialNavigationKind = "external"): void {
    const target = url?.trim();
    this.#displaySourceUrl = this.displayUrl && target ? target : undefined;
    this.#navigate(browserInitialNavigationUrl(target, this.#homeUrl(), kind));
  }
  public navigate(url: string): void {
    const target = normalizeBrowserNavigationUrl(url);
    if (target) this.#navigate(target);
  }
  public stop(): void {
    this.#contents.stop();
    if (!this.#failed) this.#setPhase("complete");
  }
  public refreshInternalPresentation(): void {
    const url = this.#contents.getURL();
    if (isBrowserHomeUrl(url, this.#internalToken)) {
      this.#navigate(this.#homeUrl());
    } else if (isBrowserErrorUrl(url, this.#internalToken) && this.#failed) {
      this.#showingErrorPage = true;
      this.#loadErrorPage();
    }
  }
  public refreshHomeTask(): void {
    const url = this.#contents.getURL();
    if (!isBrowserHomeUrl(url, this.#internalToken)) return;
    const nextKey = browserHomeTaskKey(this.presentation.homeTask(), this.presentation.homeJobs?.());
    if (nextKey !== this.#homeTaskKey) this.#navigate(this.#homeUrl());
  }
  public setBounds(bounds: Rectangle): void { this.view.setBounds(bounds); }
  public setActive(active: boolean): void {
    this.view.setVisible(active);
    this.#controls.setActive(active);
  }
  public focus(): void { this.#contents.focus(); }
  public goBack(): void {
    const history = this.#contents.navigationHistory;
    if (history.canGoBack()) history.goBack();
  }
  public goForward(): void {
    const history = this.#contents.navigationHistory;
    if (history.canGoForward()) history.goForward();
  }
  public reload(): void {
    const retryUrl = this.#showingErrorPage ? this.#failed?.retryUrl : null;
    if (retryUrl) this.#navigate(retryUrl);
    else this.#contents.reload();
  }
  public getState(): BrowserTabState {
    return browserTabState({
      id: this.id, contents: this.#contents, internalToken: this.#internalToken,
      locale: this.presentation.locale(), failure: this.#failed?.failure ?? null,
      showingErrorPage: this.#showingErrorPage, displayUrl: this.displayUrl,
      displaySourceUrl: this.#displaySourceUrl, faviconUrl: this.#favicon.get(),
      loadPhase: this.#loadPhase, find: this.#controls.findState,
      zoomFactor: this.#controls.zoomFactor,
    });
  }
  public openFind(): void { this.#controls.openFind(); }
  public searchFind(query: string): void { this.#controls.searchFind(query); }
  public nextFind(direction: "next" | "previous"): void {
    this.#controls.nextFind(direction);
  }
  public closeFind(): void { this.#controls.closeFind(); }
  public zoom(action: BrowserZoomAction): void { this.#controls.zoom(action); }
  public destroy(): void {
    this.#controls.dispose();
    if (this.#contents.isDestroyed()) return;
    (this.#contents as unknown as { destroy?: () => void }).destroy?.();
  }
  #homeUrl(): string {
    const task = this.presentation.homeTask();
    const jobs = this.presentation.homeJobs?.();
    this.#homeTaskKey = browserHomeTaskKey(task, jobs);
    return browserHomeUrl(this.presentation.theme(), this.presentation.locale(),
      this.#internalToken, task, jobs);
  }
  #navigate(url: string): void {
    this.#failed = null;
    this.#showingErrorPage = false;
    void this.#contents.loadURL(url);
  }
  #showFailure(record: BrowserFailureRecord): void {
    this.#failed = record;
    this.#favicon.clearForFailure();
    this.#loadPhase = "failed";
    this.#showingErrorPage = true;
    this.onChange();
    this.#loadErrorPage();
  }
  #loadErrorPage(): void {
    if (!this.#failed) return;
    const { failure, retryUrl } = this.#failed;
    const url = browserErrorUrl({
      failure,
      internalToken: this.#internalToken,
      locale: this.presentation.locale(),
      retryUrl: retryUrl ?? failure.url,
      theme: this.presentation.theme(),
    });
    this.#errorPages.set(url, this.#failed);
    void this.#contents.loadURL(url);
  }

  #setPhase(phase: BrowserLoadPhase): void {
    this.#loadPhase = phase;
    this.onChange();
  }
}
