import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import type { BrowserWindow } from "electron";

import { attachRendererCrashRecovery } from "../src/desktop/main/renderer-crash-recovery.js";

// The window the user is looking at gets no focus event, so a second crash used to leave it
// blank for good. It asks now; a window in the tray still waits until it is opened.
function harness(answer: () => Promise<boolean>, visible = true) {
  const window = Object.assign(new EventEmitter(), {
    webContents: new EventEmitter(), isDestroyed: () => false, isVisible: () => visible,
  });
  const state = { now: 1_000_000, reloads: 0, asked: 0 };
  attachRendererCrashRecovery(window as unknown as BrowserWindow, {
    reload: async () => { state.reloads += 1; }, now: () => state.now, record: () => undefined,
    askToReload: () => { state.asked += 1; return answer(); },
  });
  const crash = () => window.webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 3 });
  return { window, state, crash };
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("a page that keeps crashing in front of the user asks before it loads again", async () => {
  const { state, crash } = harness(async () => true);
  crash();
  await settle();
  assert.deepEqual([state.reloads, state.asked], [1, 0]);
  state.now += 1_000;
  crash();
  await settle();
  assert.deepEqual([state.reloads, state.asked], [2, 1]);
});

test("an answer other than reload loads nothing, and a hidden window is not asked about", async () => {
  const declined = harness(async () => false);
  declined.crash(); declined.crash();
  await settle();
  assert.deepEqual([declined.state.reloads, declined.state.asked], [1, 1]);
  const hidden = harness(async () => true, false);
  hidden.crash(); hidden.crash();
  await settle();
  assert.deepEqual([hidden.state.reloads, hidden.state.asked], [1, 0]);
  hidden.window.emit("focus");
  assert.equal(hidden.state.reloads, 2);
});

test("a window brought back while the question was open is not loaded twice", async () => {
  let reply!: (reload: boolean) => void;
  const { window, state, crash } = harness(() => new Promise((resolve) => { reply = resolve; }));
  crash(); crash();
  window.emit("focus");
  reply(true);
  await settle();
  assert.equal(state.reloads, 2);
});
