import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";

import type { BrowserWindow } from "electron";

import type { RecordLocalDiagnosticInput } from "../src/diagnostics/local-event-log.js";

// The module is loaded lazily so this file still reports failures (not a
// load error) when the recovery helper is missing.
const recoveryModule = "../src/desktop/main/renderer-crash-recovery.js";

function harness() {
  const window = Object.assign(new EventEmitter(), {
    destroyed: false,
    webContents: new EventEmitter(),
    isDestroyed(): boolean { return this.destroyed; },
  });
  const state = { now: 1_000_000, reloads: 0, failReload: false, events: [] as RecordLocalDiagnosticInput[] };
  const gone = (reason: string) =>
    window.webContents.emit("render-process-gone", {}, { reason, exitCode: reason === "clean-exit" ? 0 : 3 });
  const attach = async () => {
    const { attachRendererCrashRecovery } = await import(recoveryModule);
    attachRendererCrashRecovery(window as unknown as BrowserWindow, {
      reload: async () => {
        state.reloads += 1;
        if (state.failReload) throw new Error("ERR_FAILED");
      },
      now: () => state.now,
      record: (input: RecordLocalDiagnosticInput) => { state.events.push(input); },
    });
  };
  return { window, state, gone, attach };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("a crashed renderer is reloaded once and the crash is recorded", async () => {
  const { state, gone, attach } = harness();
  await attach();
  gone("crashed");
  await settle();
  assert.equal(state.reloads, 1);
  assert.deepEqual(state.events, [{
    action: "app_start",
    phase: "failure",
    detail: { stage: "renderer_gone", reason: "crashed", exitCode: 3, reloaded: true },
  }]);
});

test("a crash loop gets at most one automatic reload per minute", async () => {
  const { state, gone, attach } = harness();
  await attach();
  gone("crashed");
  state.now += 59_999;
  gone("oom");
  await settle();
  assert.equal(state.reloads, 1, "the second crash inside a minute is not reloaded");
  assert.equal(state.events.at(-1)?.detail?.reloaded, false);
  state.now += 1;
  gone("killed");
  await settle();
  assert.equal(state.reloads, 2, "a crash a minute after the last reload is reloaded again");
});

test("a clean exit, a destroyed window or a failed reload does not throw or loop", async () => {
  const { window, state, gone, attach } = harness();
  await attach();
  gone("clean-exit");
  assert.equal(state.reloads, 0);
  assert.deepEqual(state.events, []);
  state.failReload = true;
  gone("crashed");
  await settle();
  assert.equal(state.reloads, 1);
  window.destroyed = true;
  state.now += 120_000;
  gone("crashed");
  await settle();
  assert.equal(state.reloads, 1, "a destroyed window is left alone");
});

test("the main window wires crash recovery to the same renderer load", async () => {
  const source = await readFile(new URL("../src/desktop/main/index.ts", import.meta.url), "utf8");
  assert.match(source, /attachRendererCrashRecovery\(window, \{ reload: loadRenderer \}\)/u);
  assert.match(source, /void loadRenderer\(\);/u);
});
