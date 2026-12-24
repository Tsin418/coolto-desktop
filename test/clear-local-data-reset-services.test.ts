import assert from "node:assert/strict";
import test from "node:test";

import type { IpcMain } from "electron";

import {
  registerClearLocalDataIpc,
  type ClearLocalBusinessServices,
  type ClearLocalIpcInput,
} from "../src/desktop/main/clear-local-data.js";
import type { LocalClearResult } from "../src/desktop/main/privacy/local-clear-service.js";

const noop = async (): Promise<void> => undefined;

function business(agentRunning: boolean): ClearLocalBusinessServices {
  return {
    agent: { isRunning: agentRunning },
    conversations: { clearAll: noop },
    resumeDrafts: { clearAll: noop },
    selectedFiles: { clear() {} },
    deliveryResumeFiles: { clearAll: noop },
    applyDrafts: { clearAll: noop },
    agentHarness: { clearAll: noop },
    mailConnections: { clearAll: noop },
    calendar: { clearAll: noop },
    managedResumeUploads: { clearAll: noop },
  };
}

function harness(agentRunning: boolean, resetServices: () => Promise<void>) {
  const steps: string[] = [];
  const step = (name: string) => async (): Promise<void> => { steps.push(name); };
  const input: ClearLocalIpcInput = {
    services: () => business(agentRunning),
    quiesce: step("quiesce"),
    clearSync: step("sync"),
    clearBrowser: step("browser"),
    clearRendererStorage: step("renderer"),
    clearCredentials: step("credentials"),
    closeWorkspace: step("workspace"),
    resetServices: async () => { steps.push("reset"); await resetServices(); },
  };
  let handler: (() => Promise<LocalClearResult>) | undefined;
  const ipcMain = {
    handle(channel: string, listener: () => Promise<LocalClearResult>) {
      assert.equal(channel, "data:clear-local");
      handler = listener;
    },
  } as unknown as IpcMain;
  registerClearLocalDataIpc(ipcMain, input);
  return { steps, input, run: () => handler!() };
}

test("clearing local data drops the cached user services once the clear has run", async () => {
  const { steps, run } = harness(false, noop);
  const result = await run();
  assert.equal(result.status, "cleared");
  assert.deepEqual(steps, ["quiesce", "sync", "browser", "renderer", "credentials", "workspace", "reset"]);
});

test("a blocked clear keeps the services, so a running agent is not cancelled", async () => {
  const { steps, run } = harness(true, noop);
  assert.equal((await run()).status, "blocked");
  assert.deepEqual(steps, []);
});

test("a partial clear keeps the services, since the page does not reload", async () => {
  const { steps, run, input } = harness(false, noop);
  input.clearSync = async () => { steps.push("sync"); throw new Error("database is locked"); };
  assert.equal((await run()).status, "partial_failure");
  assert.equal(steps.includes("reset"), false);
});

test("a failing services reset does not turn a finished clear into an error", async () => {
  const { steps, run } = harness(false, async () => { throw new Error("quiesce failed"); });
  assert.equal((await run()).status, "cleared");
  assert.equal(steps.at(-1), "reset");
});
