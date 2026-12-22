import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { localScopeKey, syncScopeKey } from "../src/privacy/local-scope.js";
import { API, closeWorkspaces, fillWorkspace, openWorkspace } from "./support/data-restore-workspace.js";

const { app } = await import("electron");
const main = "../src/desktop/main/";
const { LocalSyncStore } = await import(`${main}sync/local-sync-store.js`);
const { ConversationRecords } = await import(`${main}privacy/conversation-records.js`);
const { WorkspaceRecovery } = await import(`${main}recovery/workspace-recovery.js`);
const { workspaceProblem } = await import(`${main}recovery/workspace-problem.js`);
const { clearAccountLocalDirectories } = await import(`${main}privacy/local-account-cleanup.js`);
const userData = app.getPath("userData");
test.after(closeWorkspaces);

/** A saved workspace whose database is closed, as it is before the app starts. */
async function savedWorkspace() {
  const space = await openWorkspace();
  const saved = await fillWorkspace(space);
  space.syncStore.close();
  const database = join(userData, "sync", syncScopeKey(API, space.ownerId));
  let store: any;
  const recovery = new WorkspaceRecovery({
    userData, apiBaseUrl: API,
    openStore: async () => { store ??= await LocalSyncStore.open(API, space.ownerId); return store; },
    openServices: async () => undefined,
    close: async () => { store?.close(); store = undefined; },
    ownerId: async () => space.ownerId,
    restReadable: async (ownerId: string) => {
      const { records, unreadable } = await new ConversationRecords(API, ownerId).all();
      return records.length > 0 || unreadable === 0;
    },
    clear: async () => { throw new Error("not used here"); },
  });
  return { ownerId: space.ownerId, saved, database, recovery, store: () => store, end: () => store?.close() };
}
const asideRoot = join(userData, "unreadable-data");
const conversationsOf = async (ownerId: string) =>
  (await new ConversationRecords(API, ownerId).all()).records.length;

test("data that opens is left alone", async () => {
  const { recovery, store, end } = await savedWorkspace();
  assert.deepEqual(await recovery.check(), { problem: null });
  await recovery.makeRoom();
  assert.equal(store().listEntities("experience").length, 1);
  await assert.rejects(stat(asideRoot), /ENOENT/u);
  end();
});

test("a damaged database is moved aside whole; conversations and drafts stay", async () => {
  const { recovery, database, ownerId, store, end } = await savedWorkspace();
  const damaged = randomBytes(8_192);
  await writeFile(join(database, "local-sync.sqlite"), damaged);
  for (const suffix of ["-wal", "-shm"]) await rm(join(database, `local-sync.sqlite${suffix}`), { force: true });
  assert.deepEqual(await recovery.check(), { problem: "database" });
  assert.deepEqual(await readFile(join(database, "local-sync.sqlite")), damaged, "looking changes nothing");
  await recovery.makeRoom();
  assert.equal(store().listEntities("experience").length, 0);
  assert.equal(await conversationsOf(ownerId), 1);
  const [day] = await readdir(asideRoot);
  assert.match(day!, /^\d{4}-\d{2}-\d{2}$/u);
  assert.deepEqual(
    await readFile(join(asideRoot, day!, "sync", syncScopeKey(API, ownerId), "local-sync.sqlite")), damaged);
  end();
});

test("a lost key, and a key that belongs to other data, are both named", async () => {
  const lost = await savedWorkspace();
  await rm(join(lost.database, "payload-key.coolto"));
  assert.deepEqual(await lost.recovery.check(), { problem: "key" });
  await assert.rejects(stat(join(lost.database, "payload-key.coolto")), /ENOENT/u, "no new key over the old data");

  const other = await savedWorkspace();
  await writeFile(join(other.database, "payload-key.coolto"), randomBytes(32).toString("base64"));
  assert.deepEqual(await other.recovery.check(), { problem: "key" }, "not an app with empty lists");
  await other.recovery.makeRoom();
  assert.deepEqual(await other.recovery.check(), { problem: null });
  other.end();
});

test("when nothing can be decrypted, everything is moved aside, and a clear removes it", async () => {
  const { recovery, database, ownerId, saved, end } = await savedWorkspace();
  const conversations = join(userData, "conversations", localScopeKey(API, ownerId));
  await writeFile(join(database, "payload-key.coolto"), "garbage");
  await writeFile(join(conversations, `${saved.conversation.id}.coolto`), "garbage");
  await recovery.makeRoom();
  assert.equal(await conversationsOf(ownerId), 0);
  const days = await readdir(asideRoot);
  const moved = (await Promise.all(days.map((day) => stat(
    join(asideRoot, day, "conversations", localScopeKey(API, ownerId), `${saved.conversation.id}.coolto`),
  ).then(() => 1, () => 0)))).reduce<number>((sum, found) => sum + found, 0);
  assert.equal(moved, 1);
  end();
  await clearAccountLocalDirectories(API, ownerId);
  await assert.rejects(stat(asideRoot), /ENOENT/u);
});

test("one damaged record does not close the whole workspace", async () => {
  const { recovery, database, end } = await savedWorkspace();
  const raw = new DatabaseSync(join(database, "local-sync.sqlite"));
  raw.prepare("UPDATE sync_entities SET payload = x'00' WHERE entity_type = 'experience'").run();
  raw.close();
  assert.deepEqual(await recovery.check(), { problem: null });
  end();
});

test("a cause that passes is waited out: nothing is moved", async () => {
  const { database } = await savedWorkspace();
  const waiting = new WorkspaceRecovery({
    userData, apiBaseUrl: API, openServices: async () => undefined, close: async () => undefined,
    openStore: async () => { throw new Error("系统安全存储不可用，拒绝打开本地同步数据库"); },
    ownerId: async () => "x", restReadable: async () => true, clear: async () => { throw new Error("no"); },
  });
  await assert.rejects(waiting.makeRoom(), /安全存储现在不可用/u);
  await stat(join(database, "local-sync.sqlite"));
});

test("every way a start can fail has a name", async () => {
  const code = (value: string) => Object.assign(new Error(value), { code: value });
  const cases: Array<[unknown, string]> = [
    [new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString."), "key"],
    [new Error("Unsupported state or unable to authenticate data"), "key"],
    [new Error("file is not a database"), "database"],
    [new Error("database disk image is malformed"), "database"],
    [new Error("database is locked"), "busy"], [code("EBUSY"), "busy"],
    [code("ENOSPC"), "disk_full"], [code("EACCES"), "no_access"], [new Error("unable to open database file"), "no_access"],
    [new Error("本机身份文件已损坏，无法确认"), "identity"],
    [new Error("wrapped", { cause: code("EPERM") }), "no_access"], [new Error("something else"), "unknown"],
  ];
  for (const [error, problem] of cases) assert.equal(workspaceProblem(error), problem, String(error));
});
