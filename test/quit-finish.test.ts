import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { constants } from "node:os";
import test from "node:test";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// After `quit` Chromium waits up to ten seconds for its network process, whose last thread gets
// no time on a busy computer. Coolto raises the priorities and ends that process itself, but
// only when every cookie is on disk.
const NETWORK = "network.mojom.NetworkService";
const { PRIORITY_HIGH, PRIORITY_LOW } = constants.priority;

class FakeApp extends EventEmitter {
  public exited = false;
  public processes = [
    { pid: 1, type: "Browser" }, { pid: 2, type: "GPU" },
    { pid: 3, type: "Utility", serviceName: NETWORK }, { pid: 4, type: "Utility", serviceName: "node.mojom.NodeService" },
  ];
  public readonly commandLine = { removeSwitch: (_name: string): void => undefined };
  public getAppMetrics(): unknown[] { return this.processes; }
  public quit(): void {
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (prevented) return;
    this.exited = true;
    this.emit("quit", {}, 0);
  }
}
const app = new FakeApp();
(globalThis as Record<string, unknown>).__cooltoQuitFinishStub = { app };
const stubUrl = `data:text/javascript,${encodeURIComponent("export const app = globalThis.__cooltoQuitFinishStub.app;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { endSoonAfterQuit, hasQuit, watchSessions } = await import("../src/desktop/main/quit-finish.js");
const { registerQuitFlush, resetQuitFlush } = await import("../src/desktop/main/quit-flush.js");

class FakeCookies extends EventEmitter {
  public writes: Array<() => void> = [];
  public flushStore(): Promise<void> { return new Promise((resolve) => { this.writes.push(resolve); }); }
}

type System = NonNullable<Parameters<typeof endSoonAfterQuit>[2]>;
function fakeSystem(platform: NodeJS.Platform = "win32", gone: number[] = []): { system: System; calls: string[] } {
  const calls: string[] = [];
  const reach = (pid: number): void => { if (gone.includes(pid)) throw new Error("kill ESRCH"); };
  return {
    calls,
    system: {
      platform, pid: 1,
      setPriority: (pid, priority) => {
        reach(pid);
        calls.push(`${pid} ${priority === PRIORITY_HIGH ? "high" : priority === PRIORITY_LOW ? "low" : priority}`);
      },
      kill: (pid) => { reach(pid); calls.push(`${pid} ended`); },
    },
  };
}

type EndApp = Parameters<typeof endSoonAfterQuit>[0];
function quitWith(options: { opensPages?: boolean; platform?: NodeJS.Platform; gone?: number[] } = {}): string[] {
  const one = new FakeApp();
  const { system, calls } = fakeSystem(options.platform, options.gone);
  one.commandLine.removeSwitch = (name) => { calls.push(`without ${name}`); };
  endSoonAfterQuit(one as unknown as EndApp, options.opensPages ?? true, system);
  assert.deepEqual(calls, [], "nothing happens before the app has quit");
  one.emit("quit", {}, 0);
  return calls;
}

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

async function quitApp(): Promise<void> {
  app.exited = false;
  resetQuitFlush();
  app.quit();
  await settle();
}

const LEFT_TO_CHROMIUM = ["1 high", "2 low", "2 high", "3 low", "3 high", "4 low", "4 high"];
/** Chromium may start a new network process, which must not empty the log of the ended one. */
const ENDED = ["1 high", "2 low", "2 high", "3 low", "3 high", "without log-net-log", "3 ended", "4 low", "4 high"];

test("nothing counts as quit before the app has quit", () => {
  assert.equal(hasQuit(), false);
  quitWith();
  assert.equal(hasQuit(), true);
});

test("a network process with unsaved cookies is left to Chromium, which waits for it", () => {
  assert.deepEqual(quitWith(), LEFT_TO_CHROMIUM);
});

test("once the cookies are saved only the network process is ended, and the others get a high priority", async () => {
  registerQuitFlush({ flushPending: async () => undefined } as unknown as UserServicesResolver);
  await quitApp();
  assert.equal(app.exited, true);
  assert.deepEqual(quitWith(), ENDED);
});

test("the app itself never drops to the low priority, where it would wait for its own next step", () => {
  assert.ok(!quitWith().includes("1 low"));
});

test("the process that only makes the storage key opens no page, so it has no cookies to wait for", () => {
  resetQuitFlush();
  assert.deepEqual(quitWith({ opensPages: false }), ENDED);
});

test("a process that has already gone does not disturb the quit", () => {
  assert.deepEqual(quitWith({ gone: [2, 3] }), ["1 high", "without log-net-log", "4 low", "4 high"]);
});

test("other systems end as before", () => {
  for (const platform of ["darwin", "linux"] as const) assert.deepEqual(quitWith({ platform }), []);
});

test("quitting writes the cookies of all sessions first; a later cookie counts as unsaved", async () => {
  const saves: Array<() => void> = [];
  watchSessions(app as unknown as Parameters<typeof watchSessions>[0]);
  const window = new FakeCookies(), browser = new FakeCookies();
  app.emit("session-created", { cookies: window, isPersistent: () => true });
  app.emit("session-created", { cookies: browser, isPersistent: () => true });
  const unseen = new FakeCookies();
  app.emit("session-created", { cookies: unseen, isPersistent: () => false });
  registerQuitFlush({
    flushPending: () => new Promise<void>((resolve) => { saves.push(resolve); }),
  } as unknown as UserServicesResolver);
  const endsNetwork = (): boolean => quitWith().includes("3 ended");
  const quit = async (duringWrite?: () => void): Promise<void> => {
    await quitApp();
    assert.equal(app.exited, false, "the quit waits");
    saves.pop()!();
    window.writes.pop()!();
    duringWrite?.();
    await settle();
    assert.equal(app.exited, false, "the cookies of the built-in browser are still being written");
    assert.equal(endsNetwork(), false);
    browser.writes.pop()!();
    await settle();
    assert.equal(app.exited, true);
  };

  await quit();
  assert.equal(endsNetwork(), true);
  browser.emit("changed");
  assert.equal(endsNetwork(), false, "a page set a cookie while its window closed");

  await quit();
  unseen.emit("changed");
  assert.equal(endsNetwork(), true, "a page read in the background keeps its cookies in memory only");
  assert.equal(unseen.writes.length, 0);

  await quit(() => browser.emit("changed"));
  assert.equal(endsNetwork(), false, "a cookie set during the write may have missed it");
  await quit();
  assert.equal(endsNetwork(), true);
  assert.equal(browser.listenerCount("changed"), 1, "quitting again adds no listener");
});

test("cookies that cannot be written do not keep Coolto open, and count as unsaved", async () => {
  const broken = { on: () => undefined, removeListener: () => undefined, flushStore: () => Promise.reject(new Error("disk full")) };
  app.emit("session-created", { cookies: broken, isPersistent: () => true });
  registerQuitFlush({ flushPending: async () => undefined } as unknown as UserServicesResolver);
  await quitApp();
  assert.equal(app.exited, true);
  assert.equal(quitWith().includes("3 ended"), false);
});
