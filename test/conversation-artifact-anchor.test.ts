import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
  type Store,
} from "./support/conversation-run-harness.js";

// Cards render under the message whose id equals their anchor, so a wrong anchor
// puts a new resume under an old reply and a dangling one hides the card.
test.after(removeConversationRunFiles);

const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { Type } = await import("@earendil-works/pi-ai");
type Detail = Awaited<ReturnType<Store["get"]>>;

const artifact = (createdAt = new Date().toISOString(), artifactId = "resume-1") =>
  ({ artifactId, checkpointId: null, title: "后端简历", createdAt });
const under = (detail: Detail, artifactId = "resume-1") => {
  const anchor = detail.resumeArtifacts.find((item) => item.artifactId === artifactId)?.anchorMessageId;
  return anchor && (detail.messages.find((message) => message.id === anchor)?.content ?? "(missing message)");
};
const at = (seconds: number) => Date.parse("2026-09-01T08:00:00.000Z") + seconds * 1000;
const iso = (seconds: number) => new Date(at(seconds)).toISOString();
const user = (text: string, seconds: number) => ({ role: "user", content: text, timestamp: at(seconds) });
const assistant = (text: string, seconds: number) =>
  ({ role: "assistant", content: [{ type: "text", text }], stopReason: "stop", timestamp: at(seconds) });

function resumeRun(store: Store, id: string, last: Parameters<typeof fauxAgent>[0][number]) {
  return fauxAgent([
    reply("你好，我可以帮你准备简历。"),
    reply(fauxToolCall("sync_resume", {}), { stopReason: "toolUse" }),
    last,
    reply("还需要我做什么？"),
  ], { tools: [{
    name: "sync_resume", label: "sync", description: "sync resume", parameters: Type.Object({}),
    execute: async () => {
      await store.addResumeArtifact(id, artifact());
      return { content: [{ type: "text" as const, text: "ok" }], details: {} };
    },
  } as never] });
}

test("a resume card created during a run sits under that run's reply", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const { agent } = resumeRun(store, id, reply("简历已生成，请在右侧查看。"));
  const runtime = conversationRuntime(() => contextFor(agent), store);
  await runtime.prompt({ conversationId: id, text: "你好" });
  const detail = await runtime.prompt({ conversationId: id, text: "帮我生成一份后端简历" });
  assert.equal(under(detail), "简历已生成，请在右侧查看。");
  assert.equal(under(await store.get(id)), "简历已生成，请在右侧查看。");
});

test("a card from a run without a reply sits under that request and stays there", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const { agent } = resumeRun(store, id, reply("", { stopReason: "error", errorMessage: "401 invalid api key" }));
  const runtime = conversationRuntime(() => contextFor(agent), store);
  await runtime.prompt({ conversationId: id, text: "你好" });
  await assert.rejects(runtime.prompt({ conversationId: id, text: "帮我生成一份后端简历" }));
  assert.equal(under(await store.get(id)), "帮我生成一份后端简历");
  const later = await runtime.prompt({ conversationId: id, text: "谢谢" });
  assert.equal(under(later), "帮我生成一份后端简历");
});

test("an older draft chosen later sits where it was added, not at the first reply", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const early = [user("你好", 0), assistant("你好！", 1)];
  await store.saveMessages(id, early as never);
  await store.addResumeArtifact(id, artifact("2026-01-01T00:00:00.000Z"));
  const now = (Date.now() - at(0)) / 1000;
  const detail = await store.saveMessages(id, [...early, assistant("已切换到通用简历。", now + 1)] as never);
  assert.equal(under(detail), "已切换到通用简历。");
});

test("an import result stays under the reply that asked for approval", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const first = [user("导入这些经历", 0), assistant("已整理好，请确认导入。", 1)];
  await store.saveMessages(id, first as never);
  await store.addExperienceImportResult(id, {
    proposalId: "import-1", sourceLabel: null, saved: [], failed: [], skippedDuplicateCount: 0, completedAt: iso(5),
  });
  const detail = await store.saveMessages(id, [...first, user("谢谢", 9), assistant("不客气。", 10)] as never);
  const anchor = detail.experienceImportArtifacts[0]?.anchorMessageId;
  assert.equal(detail.messages.find((message) => message.id === anchor)?.content, "已整理好，请确认导入。");
});

test("a card survives when the reply it was first shown under is replaced", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  await store.addResumeArtifact(id, artifact());
  const now = (Date.now() - at(0)) / 1000;
  const request = user("生成简历", now - 2);
  // The turn snapshot holds the model's own text; the final save replaces it.
  await store.saveMessages(id, [request, assistant("模型自述", now + 1)] as never);
  const detail = await store.saveMessages(id, [request, assistant("本轮修改已完成。", now + 2)] as never);
  assert.equal(under(detail), "本轮修改已完成。");
});
