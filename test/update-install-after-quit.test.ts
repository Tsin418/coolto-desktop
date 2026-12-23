import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import type { UpdateDriver, UpdateDriverEventMap } from "../src/desktop/main/update/update-types.js";

// Quitting to install an update can be cancelled: an unsaved draft opens a prompt, and
// the experience page blocks the unload. The installer closes a running app by force
// (NSIS) or moves the bundle away under it (macOS), so it must wait for the real exit.
class FakeApp extends EventEmitter {
  public quits = 0;
  public exited = false;
  public blocked = false;
  public quit(): void {
    if (this.exited) return;
    this.quits += 1;
    if (this.blocked) return; // a window prevented its close
    let prevented = false;
    this.emit("will-quit", { preventDefault: () => { prevented = true; } });
    this.exited = !prevented;
  }
}
const fakeApp = new FakeApp();
const installer = { starts: 0, exitedAtStart: undefined as boolean | undefined, options: [] as unknown[] };
(globalThis as Record<string, unknown>).__cooltoUpdateQuitStub = {
  app: fakeApp,
  autoUpdater: Object.assign(new EventEmitter(), {
    quitAndInstall: (...options: unknown[]) => { installer.starts += 1; installer.options = options; },
  }),
};
const electronUrl = `data:text/javascript,${encodeURIComponent("export const app = globalThis.__cooltoUpdateQuitStub.app;")}`;
const updaterUrl = `data:text/javascript,${encodeURIComponent("export default { autoUpdater: globalThis.__cooltoUpdateQuitStub.autoUpdater };")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(electronUrl)}, shortCircuit: true };
  if (specifier === "electron-updater") return { url: ${JSON.stringify(updaterUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { signalQuitCancelled } = await import("../src/desktop/main/window-close-quit-signal.js");
const { electronUpdaterDriver } = await import("../src/desktop/main/update/electron-updater-driver.js");
const { ElectronUpdateService } = await import("../src/desktop/main/update/electron-update-service.js");

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

test("Windows: the installer starts only once every window has agreed to close", async () => {
  let cancelled = 0;
  fakeApp.blocked = true;
  electronUpdaterDriver.quitAndInstall(() => { cancelled += 1; });
  assert.equal(fakeApp.quits, 1, "the app is asked to quit");
  assert.equal(installer.starts, 0, "nothing may close the app while its draft prompt is open");

  signalQuitCancelled(); // 取消
  assert.equal(cancelled, 1);
  fakeApp.blocked = false;
  electronUpdaterDriver.quitAndInstall(() => { cancelled += 1; });
  assert.equal(installer.starts, 1);
  assert.deepEqual(installer.options, [true, true], "without the wizard's questions, and the new version opens by itself");
  await settle();
  assert.equal(fakeApp.exited, true, "the quit still completes");
  assert.equal(installer.starts, 1, "the cancelled attempt never adds a second installer");
  assert.equal(cancelled, 1);
});

class FakeDriver implements UpdateDriver {
  public autoDownload = false;
  public autoInstallOnAppQuit = false;
  public forceDevUpdateConfig = false;
  public installs = 0;
  public cancel: () => void = () => undefined;
  readonly #handlers = new Map<string, (payload: never) => void>();
  public setFeedURL(): void {}
  public async checkForUpdates(): Promise<void> {}
  public async downloadUpdate(): Promise<void> {}
  public quitAndInstall(onCancelled: () => void): void { this.installs += 1; this.cancel = onCancelled; }
  public on<Event extends keyof UpdateDriverEventMap>(event: Event, listener: UpdateDriverEventMap[Event]): void {
    this.#handlers.set(event, listener as (payload: never) => void);
  }
  public emit(event: keyof UpdateDriverEventMap, payload: unknown): void { this.#handlers.get(event)?.(payload as never); }
}

test("Windows: a cancelled quit offers the downloaded update again", () => {
  const driver = new FakeDriver();
  const service = new ElectronUpdateService(driver, {
    feedUrl: "", currentVersion: () => "0.1.0", isPackaged: true, platform: "win32",
    exePath: () => "C:/Coolto/Coolto.exe", stagingRoot: "unused", quit: () => undefined,
  });
  service.init();
  driver.emit("update-downloaded", { version: "0.2.0" });
  service.install();
  assert.equal(service.getState().phase, "installing");
  driver.cancel();
  assert.equal(service.getState().phase, "downloaded");
  assert.equal(service.getState().updateVersion, "0.2.0");
  service.install();
  assert.equal(driver.installs, 2);
});

test("macOS: a cancelled quit stops the replacement and offers the update again", async () => {
  const stagingRoot = await mkdtemp(join(tmpdir(), "update-quit-"));
  const driver = new FakeDriver();
  const calls: string[] = [];
  try {
    const service = new ElectronUpdateService(driver, {
      feedUrl: "http://127.0.0.1:1", currentVersion: () => "0.1.0", isPackaged: true, platform: "darwin",
      exePath: () => "/Applications/Coolto.app/Contents/MacOS/Coolto", stagingRoot,
      quit: () => { calls.push("quit"); },
      download: async () => ({ bytes: 1, sha512: "hash" }),
      extractZip: async () => { await mkdir(join(stagingRoot, "0.2.0", "Coolto.app"), { recursive: true }); },
      replaceApp: async () => {
        calls.push("dispatch");
        return () => { calls.push("stop"); };
      },
    });
    service.init();
    driver.emit("update-available", { version: "0.2.0", files: [{ url: "Coolto-0.2.0.zip" }] });
    void service.download();
    for (let wait = 0; wait < 100 && service.getState().phase !== "downloaded"; wait += 1) await settle();

    service.install();
    service.install(); // a double click must not dispatch a second script
    await settle();
    assert.deepEqual(calls, ["dispatch", "quit"]);
    assert.equal(service.getState().phase, "installing");

    signalQuitCancelled();
    assert.deepEqual(calls, ["dispatch", "quit", "stop"]);
    assert.equal(service.getState().phase, "downloaded");
    service.install();
    await settle();
    assert.deepEqual(calls.slice(3), ["dispatch", "quit"]);
  } finally {
    await rm(stagingRoot, { recursive: true, force: true, maxRetries: 5 });
  }
});
