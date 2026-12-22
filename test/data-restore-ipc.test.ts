import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

import { API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, PASSPHRASE } from "./support/data-restore-workspace.js";

const { app, dialog, shell } = await import("electron");
const { registerDataRestoreIpc, DATA_RESTORE_IPC_CHANNELS } = await import(
  "../src/desktop/main/" + "privacy/data-restore-ipc.js");
test.after(closeWorkspaces);

const userData = app.getPath("userData");
const file = join(userData, "in.coolto-export.json");
const source = await openWorkspace();
await fillWorkspace(source);
await exportWorkspace(source, file);
const target = await openWorkspace();

const handlers = new Map<string, (event: unknown, value?: unknown) => unknown>();
const state = { running: false, cleared: 0, skipped: 0, reset: 0, dataOpens: true, picked: undefined as string | undefined };
const reasons: Array<string | undefined> = [];
const current = {
  ownerId: target.ownerId, apiBaseUrl: API, agent: { get isRunning() { return state.running; } },
  onboarding: { skip: async () => { state.skipped += 1; } },
  deliveryResumeFiles: target.deliveryFiles, agentHarness: { answers: target.answers },
  material: { ipc: { repository: target.materials }, host: { restorePackage: target.targets.material.restorePackage } },
};
Object.assign(dialog, {
  showOpenDialog: async () => ({ canceled: !state.picked, filePaths: state.picked ? [state.picked] : [] }),
});
Object.assign(shell, { openPath: async () => "" });
registerDataRestoreIpc({ handle: (name: string, run: never) => handlers.set(name, run) } as never, {
  window: {} as never,
  auth: {
    apiBaseUrl: API, privacy: { isCloudBusinessAllowed: true }, restore: async () => undefined,
    resumeAfterPrivacy: async () => undefined, close: async () => undefined, localOwnerId: async () => target.ownerId,
    requireSyncStore: () => { if (!state.dataOpens) throw new Error("file is not a database"); return target.syncStore; },
  } as never,
  services: { current: () => current, get: async () => current, clear: async (reason?: string) => { state.reset += 1; reasons.push(reason); } } as never,
  clearLocal: {
    services: () => undefined, getCurrentOwner: () => ({ ownerId: target.ownerId }), quiesce: async () => { state.cleared += 1; },
    clearSync: async () => undefined, clearBrowser: async () => undefined, clearRendererStorage: async () => undefined,
    clearSession: async () => undefined, clearDeviceIdentity: async () => undefined,
  } as never,
});
const call = async (name: string, value?: unknown): Promise<any> => handlers.get(name)!({}, value);

test("every announced channel is there", () => {
  assert.deepEqual([...handlers.keys()].sort(), [...DATA_RESTORE_IPC_CHANNELS].sort());
});

test("the page names no path and gets none back", async () => {
  assert.equal(await call("data:restore:choose", "C:/Windows/win.ini"), undefined, "only the dialog chooses");
  state.picked = file;
  const view = await call("data:restore:choose");
  assert.deepEqual(Object.keys(view).sort(), ["fileName", "restoreId", "sizeBytes"]);
  assert.equal(view.fileName, "in.coolto-export.json");
  state.picked = join(userData, "missing.json");
  await assert.rejects(call("data:restore:choose"), (error: Error) => !error.message.includes(userData));
});

test("malformed requests are refused before anything is read", async () => {
  for (const value of [undefined, null, {}, { restoreId: "../x", passphrase: "long enough" }, { restoreId: 1, passphrase: "a" }]) {
    await assert.rejects(call("data:restore:open", value));
  }
  await assert.rejects(call("data:restore:open", { restoreId: "x", passphrase: "p".repeat(513) }), /导出密码/u);
  await assert.rejects(call("data:restore:apply", "x"), /重新选择/u);
  await assert.rejects(call("data:restore:apply", { toString: () => "x" }), /重新选择/u);
});

test("a restore ends the tour and starts fresh services; it waits for a running Agent", async () => {
  state.picked = file;
  const { restoreId } = await call("data:restore:choose");
  await assert.rejects(call("data:restore:apply", restoreId), /导出密码/u, "not without the passphrase");
  const preview = await call("data:restore:open", { restoreId, passphrase: PASSPHRASE });
  assert.equal(preview.setAside, false);
  state.running = true;
  await assert.rejects(call("data:restore:apply", restoreId), /Agent 正在运行/u);
  state.running = false;
  assert.equal(target.syncStore.listEntities("experience").length, 0);
  const { restorePackage } = current.material.host;
  current.material.host.restorePackage = async () => { throw Object.assign(new Error("x"), { code: "ENOSPC" }); };
  const broken = await call("data:restore:apply", restoreId);
  assert.match(broken.incomplete, /磁盘空间不足.*再试一次/u);
  assert.deepEqual([state.skipped, state.reset], [0, 1], "pages load again, the tour is not over yet");
  current.material.host.restorePackage = restorePackage;
  assert.equal((await call("data:restore:apply", restoreId)).incomplete, undefined);
  assert.equal(target.syncStore.listEntities("experience").length, 1);
  assert.deepEqual([state.skipped, state.reset], [1, 2]);
  await assert.rejects(call("data:restore:apply", restoreId), /重新选择/u, "one confirmation, one restore");
  // "account_changed" withdraws what the user allowed the Agent, and would end every task here.
  assert.deepEqual(reasons, ["window_closed", "window_closed"], "a restore only adds: scheduled tasks go on");
});

test("the recovery screen can clear data whether it opens or not", async () => {
  assert.deepEqual(await call("data:recovery:check"), { problem: null });
  await call("data:recovery:clear");
  assert.equal(state.cleared, 1);
  state.dataOpens = false;
  await writeFile(join(userData, "note.txt"), "stays");
  assert.deepEqual(await call("data:recovery:check"), { problem: "database" });
  await call("data:recovery:clear");
  assert.equal(state.cleared, 2);
  state.dataOpens = true;
});
