import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";

import { MAX_OLD_REVISIONS } from "../src/experience/history-model.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-experience-history-"));
(globalThis as Record<string, unknown>).__experienceHistoryElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__experienceHistoryElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { asOlderVersion } = await import("./support/old-version-writes.js");
const { syncScopeKey } = await import("../src/privacy/local-scope.js");
const library = "../src/desktop/main/experience-library";
const { ExperienceHistoryService } = await import(`${library}/experience-history-service.js`) as
  typeof import("../src/desktop/main/experience-library/experience-history-service.js");
const { ExperienceProposalService } = await import(`${library}/experience-proposal-service.js`) as
  typeof import("../src/desktop/main/experience-library/experience-proposal-service.js");
const { ExperienceMutationExecutor } = await import(`${library}/experience-mutation-executor.js`) as
  typeof import("../src/desktop/main/experience-library/experience-mutation-executor.js");

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const API = "local://desktop";

async function workspace(userId = `user-${Math.random().toString(16).slice(2)}`) {
  const store = await LocalSyncStore.open(API, userId);
  const history = ExperienceHistoryService.open(store);
  const proposals = new ExperienceProposalService(
    store, new ExperienceMutationExecutor(store, () => undefined));
  const create = async (content: string) => proposals.execute((await proposals.prepareCreate({
    category: "work", title: "Acme", content,
  })).id).experience!.id;
  const update = async (id: string, changes: Record<string, unknown>) =>
    proposals.execute((await proposals.prepareUpdate(id, changes)).id);
  const texts = async (id: string) => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await history.list({ experienceId: id, ...(cursor ? { cursor } : {}) });
      seen.push(...page.items.map((item) => item.content));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return seen;
  };
  return { userId, store, history, proposals, create, update, texts };
}

function rawDatabase(userId: string): DatabaseSync {
  return new DatabaseSync(join(userData, "sync", syncScopeKey(API, userId), "local-sync.sqlite"));
}

test("every replaced text stays readable, newest first, after the current one", async () => {
  const { store, history, create, update, texts } = await workspace();
  const id = await create("First");
  assert.deepEqual(await texts(id), ["First"]);
  await update(id, { content: "Second" });
  await update(id, { content: "Third" });
  assert.deepEqual(await texts(id), ["Third", "Second", "First"]);
  const page = await history.list({ experienceId: id });
  assert.equal(page.items[0]!.id, store.getEntity("experience", id)!.payload.currentRevisionId);
  store.close();
});

test("changing anything but the text adds no version", async () => {
  const { store, create, update, texts } = await workspace();
  const id = await create("Same text");
  await update(id, { title: "Renamed", tags: ["Go"] });
  await update(id, { status: "archived" });
  await update(id, { status: "active" });
  assert.deepEqual(await texts(id), ["Same text"]);
  store.close();
});

// Linking a material adds a line below the text that the user never sees.
test("a version that reads the same as the next one is not listed", async () => {
  const { store, history, create, update, texts } = await workspace();
  const id = await create("First");
  const linked = "First\n\n【材料引用】mat_1\n{\"schema\":\"material.citation\",\"version\":1}";
  await update(id, { content: linked, revisionSource: "import" });
  assert.deepEqual(await texts(id), [linked]);
  await update(id, { content: "Second" });
  assert.deepEqual(await texts(id), ["Second", linked]);
  const [, earlier] = (await history.list({ experienceId: id })).items;
  assert.equal(history.earlierRevision(id, earlier!.id).content, linked);
  await update(id, { content: "First" });
  assert.throws(() => history.earlierRevision(id, earlier!.id), /已是当前内容/u);
  store.close();
});

test("an earlier text is restored through an ordinary edit and becomes a new version", async () => {
  const { store, history, proposals, create, update, texts } = await workspace();
  const id = await create("First");
  await update(id, { content: "Second" });
  const earlier = (await history.list({ experienceId: id })).items[1]!;
  const { content } = history.earlierRevision(id, earlier.id);
  const proposal = await proposals.prepareUpdate(id, { content }, "restore_revision");
  assert.equal(proposal.next!.content, "First");
  assert.deepEqual(await texts(id), ["Second", "First"], "nothing changes before the user confirms");
  proposals.execute(proposal.id);
  assert.deepEqual(await texts(id), ["First", "Second", "First"]);
  assert.throws(() => history.earlierRevision(id, earlier.id), /已是当前内容/u);
  assert.throws(() => history.earlierRevision(id, "gone"), /已不在这台电脑上/u);
  store.close();
});

test("the latest versions are kept, and pages hold ten each", async () => {
  const { store, history, create, update, texts } = await workspace();
  const id = await create("Text 0");
  for (let index = 1; index <= MAX_OLD_REVISIONS + 5; index += 1) await update(id, { content: `Text ${index}` });
  const all = await texts(id);
  assert.equal(all.length, MAX_OLD_REVISIONS + 1);
  assert.equal(all[0], `Text ${MAX_OLD_REVISIONS + 5}`);
  assert.equal(all.at(-1), "Text 5");
  assert.equal((await history.list({ experienceId: id })).items.length, 10);
  assert.deepEqual(await history.list({ experienceId: id, cursor: "pruned" }), { items: [], nextCursor: null });
  store.close();
});

test("deleting an experience deletes its versions, and only its own", async () => {
  const { userId, store, history, proposals, create, update, texts } = await workspace();
  const [gone, kept] = [await create("Gone 1"), await create("Kept 1")];
  await update(gone, { content: "Gone 2" });
  await update(kept, { content: "Kept 2" });
  proposals.execute((await proposals.prepareDelete(gone)).id);
  await assert.rejects(history.list({ experienceId: gone }), /已不存在/u);
  assert.deepEqual(await texts(kept), ["Kept 2", "Kept 1"]);
  store.close();
  const database = rawDatabase(userId);
  const ids = database.prepare("SELECT DISTINCT entity_id FROM entity_revisions").all();
  assert.deepEqual(ids.map((row) => row.entity_id), [kept]);
  database.close();
});

test("clearing local data removes every version; the stored bytes are not readable", async () => {
  const { userId, store, create, update } = await workspace();
  const id = await create("Secret wording one");
  await update(id, { content: "Secret wording two" });
  const database = rawDatabase(userId);
  const row = database.prepare("SELECT payload FROM entity_revisions").get() as { payload: Uint8Array };
  assert.equal(Buffer.from(row.payload).includes("Secret wording"), false);
  store.purgeLocal();
  assert.equal(database.prepare("SELECT 1 FROM entity_revisions").get(), undefined);
  database.close();
  store.close();
});

test("experiences edited before history existed get their earlier texts back", async () => {
  const first = await workspace();
  const { edited, deleted } = await asOlderVersion(async () => {
    const edited = await first.create("Old 1");
    await first.update(edited, { title: "Only the title" });
    await first.update(edited, { content: "Old 2" });
    await first.update(edited, { content: "Old 3" });
    const deleted = await first.create("Deleted 1");
    await first.update(deleted, { content: "Deleted 2" });
    first.proposals.execute((await first.proposals.prepareDelete(deleted)).id);
    return { edited, deleted };
  });
  first.store.close();
  // A database as the version before this one left it.
  const database = rawDatabase(first.userId);
  database.exec("DROP TABLE entity_revisions; DROP TABLE entity_revision_seeds;");
  database.close();

  const second = await workspace(first.userId);
  assert.deepEqual(await second.texts(edited), ["Old 3", "Old 2", "Old 1"]);
  await assert.rejects(second.history.list({ experienceId: deleted }), /已不存在/u);
  await second.update(edited, { content: "New 4" });
  second.store.close();

  const third = await workspace(first.userId);
  assert.deepEqual(await third.texts(edited), ["New 4", "Old 3", "Old 2", "Old 1"]);
  third.store.close();
});

test("a batch keeps the replaced text of every experience in it", async () => {
  const { store, proposals, create, texts } = await workspace();
  const [a, b] = [await create("A before"), await create("B before")];
  proposals.executeMany([
    (await proposals.prepareUpdate(a, { content: "A after" })).id,
    (await proposals.prepareUpdate(b, { title: "Only the title" })).id,
  ]);
  assert.deepEqual(await texts(a), ["A after", "A before"]);
  assert.deepEqual(await texts(b), ["B before"]);
  store.close();
});

test("one unreadable old write or version costs only that version", async () => {
  const first = await workspace();
  const id = await asOlderVersion(async () => {
    const created = await first.create("第一版");
    await first.update(created, { content: "第二版" });
    await first.update(created, { content: "第三版" });
    return created;
  });
  first.store.close();
  const database = rawDatabase(first.userId);
  database.exec("DELETE FROM entity_revisions; DELETE FROM entity_revision_seeds");
  database.exec("UPDATE local_outbox SET payload = x'00' WHERE rowid = (SELECT MIN(rowid) FROM local_outbox)");
  database.close();
  const next = await workspace(first.userId);
  assert.deepEqual(await next.texts(id), ["第三版", "第二版"]);
  await next.update(id, { content: "第四版" });
  next.store.close();
  const again = rawDatabase(first.userId);
  again.exec("UPDATE entity_revisions SET payload = x'00' WHERE rowid = (SELECT MIN(rowid) FROM entity_revisions)");
  again.close();
  const last = await workspace(first.userId);
  assert.deepEqual(await last.texts(id), ["第四版", "第三版"]);
  last.store.close();
});
