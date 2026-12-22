import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import type { BrowserWindow } from "electron";

import { attachRendererCrashRecovery } from "../src/desktop/main/renderer-crash-recovery.js";

// A second crash inside a minute is not reloaded, so that a page that crashes on load
// cannot spin. The window stays blank then, and must come back when the user returns to it.
function harness() {
  const window = Object.assign(new EventEmitter(), {
    destroyed: false,
    webContents: new EventEmitter(),
    isDestroyed(): boolean { return this.destroyed; },
  });
  const state = { now: 1_000_000, reloads: 0, failReload: false };
  attachRendererCrashRecovery(window as unknown as BrowserWindow, {
    reload: async () => {
      state.reloads += 1;
      if (state.failReload) throw new Error("ERR_FAILED");
    },
    now: () => state.now,
    record: () => undefined,
  });
  const crash = () => window.webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 3 });
  return { window, state, crash };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("a window left blank by a repeated crash is reloaded when the user comes back to it", async () => {
  const { window, state, crash } = harness();
  window.emit("focus");
  assert.equal(state.reloads, 0, "focusing a healthy window reloads nothing");
  crash();
  state.now += 1_000;
  crash();
  await settle();
  assert.equal(state.reloads, 1, "no automatic reload loop");

  window.emit("focus");
  await settle();
  assert.equal(state.reloads, 2);
  window.emit("focus");
  assert.equal(state.reloads, 2, "the recovered page is left alone");
});

test("a load replaced by a newer one never causes a reload of the recovered page", async () => {
  const window = Object.assign(new EventEmitter(), { webContents: new EventEmitter(), isDestroyed: () => false });
  const loads: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
  let now = 1_000_000;
  attachRendererCrashRecovery(window as unknown as BrowserWindow, {
    reload: () => new Promise<void>((resolve, reject) => { loads.push({ resolve, reject }); }),
    now: () => now,
    record: () => undefined,
  });
  const crash = () => window.webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 3 });
  crash();
  now += 1_000;
  crash(); // while the first reload is still loading
  window.emit("focus");
  assert.equal(loads.length, 2);
  loads[0]!.reject(new Error("ERR_ABORTED (-3)"));
  loads[1]!.resolve();
  await settle();
  window.emit("focus");
  assert.equal(loads.length, 2, "a healthy page keeps its state");
});

test("a page whose reload failed is tried again on the next focus", async () => {
  const { window, state, crash } = harness();
  state.failReload = true;
  crash();
  await settle();
  assert.equal(state.reloads, 1);
  state.failReload = false;
  window.emit("focus");
  await settle();
  assert.equal(state.reloads, 2);
  window.destroyed = true;
  crash();
  window.emit("focus");
  assert.equal(state.reloads, 2);
});
