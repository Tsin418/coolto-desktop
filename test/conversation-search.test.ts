import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// An old conversation could only be found by scrolling through every title.
const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-search-"));
let decrypted = 0;
(globalThis as Record<string, unknown>).__cooltoConversationSearchStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => { decrypted += 1; return value.toString("utf8"); },
  },
};
const stubSource = "const stub = globalThis.__cooltoConversationSearchStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");
const { wrapInternalPrompt } = await import("../src/agent/internal-prompt.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const store = new ConversationStore("https://api.example", "owner-a");
let clock = Date.parse("2026-01-01T00:00:00.000Z");
const user = (text: string) => ({ role: "user", content: [{ type: "text", text }], timestamp: clock += 1000 }) as any;
const assistant = (text: string, extra: object[] = []) => ({
  role: "assistant", content: [{ type: "text", text }, ...extra], timestamp: clock += 1000,
}) as any;
async function conversation(title: string, messages: any[]): Promise<string> {
  const { id } = await store.create();
  await store.saveMessages(id, messages);
  await store.rename(id, title);
  return id;
}

test("a conversation is found by its title and by what was said in it, newest first", async () => {
  const kafka = await conversation("简历修改", [
    user("帮我把第二段写短一点"),
    assistant("改好了。**对账差错率**由 0.8% 降至 0.05%，我把 Kafka 补偿机制放到了第一句，其余内容都没有动，你再看看顺序是否合适。"),
  ]);
  const titled = await conversation("Kafka 面试准备", [user("你好")]);
  await conversation("无关", [user("今天天气")]);

  assert.deepEqual((await store.search("kafka")).map((hit) => hit.id), [titled, kafka]);
  const [byTitle, byText] = await store.search("KAFKA");
  assert.equal(byTitle!.snippet, undefined, "the title already shows it");
  assert.match(byText!.snippet!, /^…降至 0.05%，我把 Kafka 补偿机制/u);
  assert.doesNotMatch(byText!.snippet!, /\*\*/u, "a preview is not Markdown");
  // Every word counts, wherever it was said.
  assert.deepEqual((await store.search("差错率 第二段")).map((hit) => hit.id), [kafka]);
  assert.deepEqual(await store.search("差错率 天气"), []);
  assert.deepEqual(await store.search("   "), []);
});

test("only what the user can read is searched", async () => {
  await conversation("内部", [
    user(wrapInternalPrompt("宿主暗号一")),
    assistant("先查一下", [{ type: "toolCall", id: "1", name: "search_jds", arguments: { query: "暗号二" } }]),
    assistant("好的"),
  ]);
  assert.deepEqual(await store.search("暗号"), []);
});

test("typing on does not read every file again, and a changed or deleted conversation is not stale", async () => {
  const id = await conversation("会变", [user("第一版内容")]);
  await store.search("第一版");
  const before = decrypted;
  assert.equal((await store.search("第一版内容")).length, 1);
  assert.equal(decrypted, before, "unchanged files stay read");
  await store.saveMessages(id, [user("第一版内容"), assistant("补充了向量检索")]);
  assert.deepEqual((await store.search("向量检索")).map((hit) => hit.id), [id]);
  await store.delete(id);
  assert.deepEqual(await store.search("向量检索"), []);
});

test("300 long conversations answer quickly", async () => {
  const text = "负责订单中台的服务拆分与稳定性建设，".repeat(60);
  const ids: string[] = [];
  for (let index = 0; index < 300; index += 1) {
    ids.push(await conversation(`对话 ${index}`, Array.from({ length: 20 }, (_, line) => user(`${text}${index}-${line}`))));
  }
  await store.search("预热");
  const started = performance.now();
  const hits = await store.search("稳定性建设 299-19");
  const elapsed = performance.now() - started;
  assert.deepEqual(hits.map((hit) => hit.id), [ids[299]]);
  assert.ok(elapsed < 1000, `took ${Math.round(elapsed)} ms`);
});

// A virus scanner holds a file for a moment. The conversation then stayed out of every search.
test("a conversation that could not be read once is found when it can be read again", async () => {
  const id = await conversation("锁住的对话", [user("关于 Flink 的问题")]);
  const stub = (globalThis as any).__cooltoConversationSearchStub.safeStorage;
  const { decryptString } = stub;
  stub.decryptString = () => { throw new Error("EBUSY"); };
  try { assert.deepEqual(await store.search("flink"), []); } finally { stub.decryptString = decryptString; }
  assert.deepEqual((await store.search("flink")).map((hit) => hit.id), [id]);
});
