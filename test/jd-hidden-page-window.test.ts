import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { connect } from "node:net";
import test from "node:test";

/** The window of Electron, as far as the background page uses it. */
class FakeWindow extends EventEmitter {
  public static made: FakeWindow[] = [];
  public destroyed = false;
  public readonly webContents = Object.assign(new EventEmitter(), {
    setAudioMuted: () => undefined, setUserAgent: () => undefined, setWebRTCIPHandlingPolicy: () => undefined,
    setWindowOpenHandler: () => undefined, loadURL: async () => undefined,
  });
  public constructor(public readonly options: unknown) { super(); FakeWindow.made.push(this); }
  public isDestroyed(): boolean { return this.destroyed; }
  public destroy(): void { this.destroyed = true; this.emit("closed"); }
}
let port = 0, cleared = 0, refuses = false;
const none = async (): Promise<void> => undefined;
const own = Object.assign(new EventEmitter(), {
  clearStorageData: async () => { cleared += 1; }, clearCache: none, clearAuthCache: none, closeAllConnections: none,
  setProxy: async ({ proxyRules }: { proxyRules: string }) => { port = Number(new URL(proxyRules).port); if (refuses) throw new Error("no proxy"); },
  setPermissionCheckHandler: () => undefined, setPermissionRequestHandler: () => undefined, setDevicePermissionHandler: () => undefined,
  webRequest: Object.fromEntries(["onBeforeRequest", "onBeforeSendHeaders", "onCompleted", "onErrorOccurred", "onHeadersReceived"].map((name) => [name, () => undefined])),
});
(globalThis as Record<string, unknown>).__cooltoHiddenPageStub = { BrowserWindow: FakeWindow, session: { fromPartition: () => own } };
const stub = `data:text/javascript,${encodeURIComponent("export const { BrowserWindow, session } = globalThis.__cooltoHiddenPageStub;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  return specifier === "electron" ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(specifier, context);
}`)}`);
(process.versions as Record<string, string>).chrome ??= "148.0.0.0";
const { openHiddenPage } = await import("../src/desktop/main/jd-library/hidden-page-window.js");

const listens = (at: number): Promise<boolean> => new Promise((resolve) => {
  const socket = connect(at, "127.0.0.1", () => { socket.destroy(); resolve(true); });
  socket.on("error", () => resolve(false));
});

test("closing leaves no window, no way out and none of the site's data", async () => {
  const view = await openHiddenPage(1);
  assert.equal(await listens(port), true);
  const before = cleared;
  view.close();
  view.close();
  assert.equal(FakeWindow.made.at(-1)!.destroyed, true);
  assert.equal(cleared, before + 1);
  assert.equal(await listens(port), false);
});

test("when the page cannot be opened, nothing stays behind either", async () => {
  refuses = true;
  const windows = FakeWindow.made.length;
  await assert.rejects(openHiddenPage(1), /no proxy/u);
  refuses = false;
  assert.equal(FakeWindow.made.length, windows);
  assert.equal(await listens(port), false);
});

test("a crash, a window the page closed and a file instead of a page are told at once", async () => {
  for (const [happens, told] of [
    [(window: FakeWindow) => window.webContents.emit("render-process-gone"), "gone"],
    [(window: FakeWindow) => window.destroy(), "gone"],
    [(window: FakeWindow) => window.webContents.emit("did-stop-loading"), "gone"],
    [(window: FakeWindow) => { window.webContents.emit("did-fail-load", {}, -105, "", "", true); window.webContents.emit("did-stop-loading"); }, "connect"],
    [(window: FakeWindow) => { window.webContents.emit("did-navigate"); window.webContents.emit("did-stop-loading"); }, undefined],
  ] as const) {
    const view = await openHiddenPage(1);
    assert.equal(view.failed(), undefined);
    happens(FakeWindow.made.at(-1)!);
    assert.equal(view.failed(), told);
    view.close();
  }
});
