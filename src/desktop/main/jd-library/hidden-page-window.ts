/**
 * The unseen window a page is read in. It has a session of its own that lives in memory, so the site
 * learns nothing about the user: no cookies or sign-in of the built-in browser. It gets no
 * permission, opens nothing, stays silent, and leaves through the checking proxy only. What it asks
 * the system for (a file, a passkey, a device) would show on the screen of the user, so it cannot ask.
 */
import { BrowserWindow, session, type Session } from "electron";

import { readPageSnapshot } from "../browser/browser-content-reader.js";
import { readPageLinks } from "../browser/browser-page-links.js";
import { buildBrowserUserAgent } from "../browser/browser-user-agent.js";
import { allowedInHiddenPage, asksForServiceWorker, mayMoveTo, sandboxedHeaders } from "./hidden-page-guard.js";
import { startHiddenPageProxy, type HiddenPageProxyOptions } from "./hidden-page-proxy.js";
import type { HiddenPageView } from "./hidden-page-reader.js";

/** Never needed to read text. */
const NOT_LOADED = new Set(["image", "media", "font"]);
const prepared = new WeakSet<Session>();
/** Per session, the requests of the page now open in it. */
const underWay = new WeakMap<Session, Set<number>>();

/** `network` is only given by checks, which stand in their own site for a public one. */
export async function openHiddenPage(slot: number, network: Pick<HiddenPageProxyOptions, "lookup" | "connect"> = {}): Promise<HiddenPageView> {
  // Without "persist:" nothing of it is written to disk.
  const own = session.fromPartition(`coolto-hidden-page-${slot}`);
  prepare(own);
  await Promise.all([own.clearStorageData(), own.clearCache(), own.clearAuthCache()]);
  let tooLarge = false;
  const proxy = await startHiddenPageProxy({ ...network, onTooLarge: () => { tooLarge = true; } });
  try {
    // "<-loopback>" sends requests to this computer to the proxy as well, which refuses them.
    await own.setProxy({ proxyRules: `http://127.0.0.1:${proxy.port}`, proxyBypassRules: "<-loopback>" });
    await own.closeAllConnections();
    const view = viewOf(own, proxy.close);
    return { ...view, failed: () => tooLarge ? "size" : view.failed() };
  } catch (error) {
    proxy.close();
    throw error;
  }
}

function viewOf(own: Session, cutOff: () => void): HiddenPageView {
  const requests = new Set<number>();
  underWay.set(own, requests);
  const window = new BrowserWindow({
    show: false, width: 1280, height: 900, focusable: false, skipTaskbar: true,
    webPreferences: {
      session: own, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false,
      disableDialogs: true, backgroundThrottling: false, devTools: false, spellcheck: false,
      autoplayPolicy: "document-user-activation-required",
    },
  });
  const contents = window.webContents;
  contents.setAudioMuted(true);
  contents.setUserAgent(buildBrowserUserAgent({ chromeVersion: process.versions.chrome, platform: process.platform }));
  contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, url) => { if (!mayMoveTo(url)) event.preventDefault(); });
  contents.on("will-redirect", (event, url) => { if (!allowedInHiddenPage(url)) event.preventDefault(); });
  // Leaves without asking.
  contents.on("will-prevent-unload", (event) => event.preventDefault());
  let failed: ReturnType<HiddenPageView["failed"]>;
  let loading = true;
  let arrived = false;
  contents.on("did-navigate", () => { arrived = true; });
  // A file, or an address that is not let through, ends the loading before there is any page.
  contents.on("did-stop-loading", () => { loading = false; if (!arrived) failed ??= "gone"; });
  // A page it moved on to and could not reach leaves an error page, which would be waited for in vain.
  contents.on("did-fail-load", (_event, code, _words, _url, isMainFrame) => { if (isMainFrame && code !== -3) failed ??= "connect"; });
  contents.on("render-process-gone", () => { failed ??= "gone"; });
  // The page can close its own window.
  window.on("closed", () => { failed ??= "gone"; });
  let closed = false;
  return {
    load: (url) => { void contents.loadURL(url).catch(() => undefined); },
    // Out of reach for the scripts of the page, which nobody has chosen to trust by opening it.
    read: async () => ({ snapshot: await readPageSnapshot(contents, { isolated: true }), links: await readPageLinks(contents, { isolated: true }) }),
    busy: () => loading || requests.size > 0,
    failed: () => failed,
    close: () => {
      if (closed) return;
      closed = true;
      if (!window.isDestroyed()) window.destroy();
      cutOff();
      // While the app quits the session goes with it.
      void own.clearStorageData().catch(() => undefined);
    },
  };
}

/** Once per session: Electron keeps a session for as long as the app runs. */
function prepare(own: Session): void {
  if (prepared.has(own)) return;
  prepared.add(own);
  own.setPermissionCheckHandler(() => false);
  own.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  own.setDevicePermissionHandler(() => false);
  own.on("will-download", (event) => event.preventDefault());
  own.webRequest.onBeforeRequest((details, answer) => {
    const cancel = NOT_LOADED.has(details.resourceType) || !allowedInHiddenPage(details.url);
    // A socket stays open for as long as the page does.
    if (!cancel && details.resourceType !== "webSocket") underWay.get(own)?.add(details.id);
    answer({ cancel });
  });
  own.webRequest.onBeforeSendHeaders((details, answer) => answer({ cancel: asksForServiceWorker(details.requestHeaders) }));
  const ended = ({ id }: { id: number }) => { underWay.get(own)?.delete(id); };
  own.webRequest.onCompleted(ended);
  own.webRequest.onErrorOccurred(ended);
  own.webRequest.onHeadersReceived((details, answer) => {
    const document = details.resourceType === "mainFrame" || details.resourceType === "subFrame";
    answer(document ? { responseHeaders: sandboxedHeaders(details.responseHeaders ?? {}) } : {});
  });
}
