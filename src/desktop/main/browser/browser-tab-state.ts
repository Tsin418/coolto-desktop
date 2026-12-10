import type { WebContents } from "electron";

import type {
  BrowserFindState,
  BrowserLoadPhase,
  BrowserLocale,
  BrowserTabState,
} from "../../shared/types.js";
import { browserErrorTitle, isBrowserErrorUrl } from "./browser-error-page.js";
import { isBrowserHomeUrl } from "./browser-home-page.js";

export interface BrowserTabStateInput {
  id: string;
  contents: WebContents;
  internalToken: string;
  locale: BrowserLocale;
  failure: BrowserTabState["failure"];
  showingErrorPage: boolean;
  displayUrl: string | undefined;
  displaySourceUrl: string | undefined;
  faviconUrl: string | null;
  loadPhase: BrowserLoadPhase;
  find: BrowserFindState;
  zoomFactor: number;
}

/**
 * Projects a tab into the shell/agent state. A destroyed WebContents throws on every
 * call, so a tab whose page closed itself (or whose contents is going away) reads as
 * an empty page instead of breaking every state push.
 */
export function browserTabState(input: BrowserTabStateInput): BrowserTabState {
  const { contents, internalToken, locale } = input;
  const alive = !contents.isDestroyed();
  const rawUrl = alive ? contents.getURL() : "";
  const english = locale === "en-US";
  const home = isBrowserHomeUrl(rawUrl, internalToken);
  const failed = isBrowserErrorUrl(rawUrl, internalToken) ? input.failure : null;
  return {
    id: input.id,
    title: home ? english ? "New tab" : "新标签页"
      : failed ? browserErrorTitle(locale)
        : (alive ? contents.getTitle() : "") || (english ? "Loading…" : "加载中…"),
    url: home ? null : failed ? failed.url
      : input.displayUrl && rawUrl === input.displaySourceUrl ? input.displayUrl : rawUrl || null,
    isLoading: alive && !input.showingErrorPage && contents.isLoading(),
    canGoBack: alive && contents.navigationHistory.canGoBack(),
    canGoForward: alive && contents.navigationHistory.canGoForward(),
    faviconUrl: input.faviconUrl,
    failure: input.failure ? { ...input.failure } : null,
    loadPhase: input.loadPhase,
    find: input.find,
    zoomFactor: input.zoomFactor,
  };
}
