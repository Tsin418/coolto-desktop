import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-tidy-"));
(globalThis as Record<string, unknown>).__cooltoTidyElectronStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoTidyElectronStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");
const { tidyConversations } = await import("../src/desktop/main/conversation-tidy.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const noTasks = { list: async () => [] };
let owner = 0;
const newStore = () => new ConversationStore("https://api.example", `owner-${owner += 1}`);

test("chats nobody wrote in are removed when the app opens, the newest one stays", async () => {
  const store = newStore();
  const written = await store.create();
  await store.saveMessages(written.id, [{ role: "user", content: "帮我看看这个岗位", timestamp: 1 }]);
  await store.create();
  const named = await store.create();
  await store.rename(named.id, "留着以后用");
  const card = await store.create();
  await store.saveUndecidedJobs(card.id, [{ id: "p1" } as never]);
  await sleep(5);
  const newest = await store.create();
  const left = await tidyConversations(store, noTasks);
  assert.deepEqual(new Set(left.map(({ id }) => id)), new Set([written.id, named.id, card.id, newest.id]));
  assert.equal(left[0]?.id, newest.id);
});

test("the chat of a task is named after the task and never removed", async () => {
  const store = newStore();
  const task = await store.create();
  await sleep(5);
  const before = await store.get(task.id);
  await store.create();
  const left = await tidyConversations(store, {
    list: async () => [{ conversationId: task.id, goal: "识别求职邮件，\n并写入「投递与面试」" }],
  });
  const kept = left.find(({ id }) => id === task.id);
  assert.equal(kept?.title, "识别求职邮件， 并写入「投递与面试」");
  assert.equal(kept?.updatedAt, before.updatedAt, "naming is no activity in the chat");
});

test("a name the user gave stays when a task starts in the chat", async () => {
  const store = newStore();
  const { id } = await store.create();
  await store.rename(id, "字节后端");
  await store.nameUntitled(id, "寻找并投递匹配岗位");
  assert.equal((await store.get(id)).title, "字节后端");
});

test("nothing is removed while the tasks cannot be read", async () => {
  const store = newStore();
  await store.create();
  await sleep(5);
  await store.create();
  const left = await tidyConversations(store, { list: async () => { throw new Error("damaged"); } });
  assert.equal(left.length, 2);
});
