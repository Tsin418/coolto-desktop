import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";

import type { ConversationDetail, MatchReportArtifactData } from "../src/desktop/shared/types.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
  type Runtime, type Store,
} from "./support/conversation-run-harness.js";
import { analysisArguments, GAP, localData } from "./support/match-report-fixture.js";

test.after(removeConversationRunFiles);

const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { MatchReportStore } = await import("../src/match/report-store.js");
const { createPrepareMatchAnalysisTool } = await import("../src/tools/prepare-match-analysis.js");
const { refreshMatchReports } = await import("../src/desktop/main/match-emitter.js");
const { writeConversationFile } = await import("../src/desktop/main/conversation-file.js");
const { app } = await import("electron");
const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// A computed path: the Node type check does not know the renderer's aliases.
const { useMatchReports } = await import(
  new URL("../src/desktop/renderer/src/chat/use-match-reports.ts", import.meta.url).href,
);

type LocalData = ReturnType<typeof localData>;

/** One app process: a new store object, runtime, context and renderer state on the same files. */
function launch(data: LocalData, responses: Parameters<typeof fauxAgent>[0]) {
  const store = newConversationStore();
  store.matchReports.connect(data);
  const matchReportStore = new MatchReportStore();
  const { agent } = fauxAgent(responses, {
    tools: [createPrepareMatchAnalysisTool(data.jds, data.experiences, matchReportStore) as never],
  });
  const runtime: Runtime = conversationRuntime(() => ({}), store);
  AgentContextFactory.prototype.create = function (this: unknown, id: string) {
    const context = contextFor(agent, { matchReportStore });
    (this as { dependencies: { events: { subscribe(id: string, context: object): void } } })
      .dependencies.events.subscribe(id, context);
    return context as never;
  };
  return { store, runtime };
}

const analysis = (data: LocalData) =>
  reply(fauxToolCall("prepare_match_analysis", analysisArguments(data)), { stopReason: "toolUse" });

/** What the chat view shows when the conversation is opened. */
function open(detail: ConversationDetail): MatchReportArtifactData[] {
  const view = useMatchReports();
  view.switchConversation(detail.id, detail.matchReports);
  return view.matchReports.value;
}

async function analysed(data: LocalData): Promise<{ id: string; store: Store }> {
  const { store, runtime } = launch(data, [
    reply("你好，需要我做什么？"), analysis(data), reply("匹配度中等，主要缺口是 Vue。"), reply("不客气。"),
  ]);
  const { id } = await store.create();
  await runtime.prompt({ conversationId: id, text: "你好" });
  await runtime.prompt({ conversationId: id, text: "帮我匹配这个岗位" });
  await runtime.prompt({ conversationId: id, text: "谢谢" });
  return { id, store };
}

test("a match report card is back under its reply after a relaunch", async () => {
  const data = localData();
  const { id } = await analysed(data);
  const detail = await launch(data, []).store.get(id);
  const cards = open(detail);
  assert.equal(cards.length, 1, "the card is shown again, once");
  assert.equal(detail.messages.find((message) => message.id === cards[0]!.anchorMessageId)?.content,
    "匹配度中等，主要缺口是 Vue。");
  assert.equal(cards[0]!.jdTitle, "前端工程师");
  assert.equal(cards[0]!.jdCompany, "字节跳动");
  assert.equal(cards[0]!.expired, false);
  assert.equal(cards[0]!.gaps[0]!.requirementText, "精通 Vue");
  assert.equal(cards[0]!.gaps[0]!.explanation, GAP);
});

test("after a relaunch the Agent still has the report when a resume is requested", async () => {
  const data = localData();
  const { id } = await analysed(data);
  let seen = "";
  const { runtime } = launch(data, [async (context: unknown) => {
    seen = JSON.stringify(context);
    return reply("好的，开始生成。")();
  }] as never);
  await runtime.prompt({ conversationId: id, text: "请基于当前匹配报告，为岗位「前端工程师」生成针对性一页简历。" });
  assert.match(seen, /prepare_match_analysis/u);
  assert.match(seen, /jd-1/u);
  assert.match(seen, new RegExp(GAP, "u"));
});

test("a report whose experience changed while the app was closed opens as outdated", async () => {
  const data = localData();
  const { id } = await analysed(data);
  data.rewrite();
  const second = launch(data, []);
  const before = (await second.store.list()).find((item) => item.id === id)!.updatedAt;
  const [card] = open(await second.store.get(id));
  assert.equal(card!.expired, true);
  assert.ok(card!.anchorMessageId, "it stays under its reply");
  assert.equal((await second.store.list()).find((item) => item.id === id)!.updatedAt, before,
    "expiring is not activity: the conversation keeps its place in the list");
  // Outdated stays outdated, exactly like in a running app.
  data.restore();
  assert.equal(open(await launch(data, []).store.get(id))[0]!.expired, true);
});

for (const [name, change] of Object.entries({
  "the job text changed": (data: LocalData) => { data.jd.jdHash = "jd-hash-2"; },
  "a requirement changed": (data: LocalData) => { data.jd.requirementText = "精通 Svelte"; },
  "the job was deleted": (data: LocalData) => { data.failures.jd = new Error("JD jd-1 不存在"); },
})) {
  test(`a saved report opens as outdated when ${name} while the app was closed`, async () => {
    const data = localData();
    const { id } = await analysed(data);
    change(data);
    assert.equal(open(await launch(data, []).store.get(id))[0]!.expired, true);
  });
}

test("data that cannot be read right now neither blocks the conversation nor expires the report", async () => {
  const data = localData();
  const { id } = await analysed(data);
  data.failures.experience = new Error("同步 Store 尚未启动");
  const { store } = launch(data, []);
  assert.equal(open(await store.get(id))[0]!.expired, false);
  delete data.failures.experience;
  data.rewrite();
  assert.equal(open(await store.get(id))[0]!.expired, true);
});

test("two overlapping reads of a conversation both see the report as outdated", async () => {
  const data = localData();
  const { id } = await analysed(data);
  data.rewrite();
  const { store } = launch(data, []);
  for (const detail of await Promise.all([store.get(id), store.get(id)])) {
    assert.equal(open(detail)[0]!.expired, true);
  }
});

test("a restored card turns outdated when data changes, without any message being sent", async () => {
  const data = localData();
  const { id } = await analysed(data);
  const { store } = launch(data, []);
  const view = useMatchReports();
  const early = await store.get(id);
  view.switchConversation(id, early.matchReports);
  const target = {
    isDestroyed: () => false,
    send: (_channel: string, sent: { conversationId: string; event: { data: MatchReportArtifactData } }) =>
      view.add(sent.conversationId, sent.event.data),
  } as never;
  await refreshMatchReports(target, store);
  assert.equal(view.matchReports.value[0].expired, false);
  const anchor = view.matchReports.value[0].anchorMessageId;
  data.rewrite();
  await refreshMatchReports(target, store);
  assert.equal(view.matchReports.value[0].expired, true);
  assert.equal(view.matchReports.value[0].anchorMessageId, anchor);
  view.switchConversation(id, early.matchReports);
  assert.equal(view.matchReports.value[0].expired, true, "an older read does not bring it back");
  assert.equal(view.matchReports.value.length, 1);
});

const conversationFiles = async () => {
  const names = await readdir(app.getPath("userData"), { recursive: true });
  return Promise.all(names.filter((name) => name.endsWith(".coolto"))
    .map(async (name) => ({ name, text: await readFile(`${app.getPath("userData")}/${name}`, "utf8") })));
};

test("the report is stored in the conversation's own file and goes with it", async () => {
  const data = localData();
  const { id, store } = await analysed(data);
  const holding = async () => (await conversationFiles())
    .filter(({ name, text }) => name.includes(id) || text.includes(id)).map(({ name }) => name);
  assert.equal((await holding()).length, 1);
  assert.ok((await holding())[0]!.endsWith(`${id}.coolto`));
  await store.delete(id);
  assert.deepEqual(await holding(), []);
  data.rewrite();
  const sent: unknown[] = [];
  await refreshMatchReports({ isDestroyed: () => false, send: (...event: unknown[]) => sent.push(event) } as never, store);
  assert.deepEqual(sent, []);
  assert.deepEqual(await holding(), [], "a later data change does not bring the file back");
});

test("clearing local data removes saved reports", async () => {
  const data = localData();
  const { store } = await analysed(data);
  await store.clearAll();
  assert.deepEqual(await conversationFiles(), []);
});

test("a conversation file written before reports were saved still loads", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const { name } = (await conversationFiles()).find((file) => file.name.includes(id))!;
  const at = "2026-08-01T08:00:00.000Z";
  await writeConversationFile(`${app.getPath("userData")}/${name}`, {
    version: 3, id, ownerId: "owner-a", title: "旧对话", createdAt: at, updatedAt: at,
    agentMessages: [{ role: "user", content: "你好", timestamp: Date.parse(at) }], resumeArtifacts: [],
  }, "https://api.example", "owner-a");
  const { store: relaunched } = launch(localData(), []);
  const detail = await relaunched.get(id);
  assert.equal(detail.title, "旧对话");
  assert.equal(detail.messages.length, 1);
  assert.deepEqual(open(detail), []);
});
