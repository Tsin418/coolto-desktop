import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import type { ConversationDetail, DesktopApprovalRequest } from "../src/desktop/shared/types.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// Only one job can be on the card. A second one threw the first away, and it depended on the
// model remembering it whether the user ever saw it again; after a restart none came back.
test.after(removeConversationRunFiles);
const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { createActionApprovalManager } = await import("../src/actions/create-action-approvals.js");
const { ExperienceImportProposalStore } = await import("../src/import/proposal-store.js");
const { JdProposalStore } = await import("../src/jd/proposal-store.js");
const { createPrepareJdImportTool } = await import("../src/tools/prepare-jd-import.js");
const { registerConversationAgentIpc } = await import("../src/desktop/main/conversation-agent-ipc.js");

const POSTING = "三个岗位：前端工程师，要求 React。后端工程师，要求 Go。测试工程师，要求 Playwright。";
const job = (title: string, skill: string, rawText = `${title}，要求 ${skill}。`) => ({
  title, company: "星河科技", rawText,
  requirements: [{ text: `要求 ${skill}`, category: "skill", importance: "high" as const, keywords: [skill] }],
});
const FRONTEND = job("前端工程师", "React");
const BACKEND = job("后端工程师", "Go");
const QA = job("测试工程师", "Playwright");
const prepare = (...jobs: object[]) =>
  reply(jobs.map((params) => fauxToolCall("prepare_jd_import", params as never)), { stopReason: "toolUse" });

/** One app process on the same files, with the real tool, approvals, store and IPC. */
function launch(responses: Parameters<typeof fauxAgent>[0], options: { failing?: () => boolean; saved?: Map<string, string> } = {}) {
  const store = newConversationStore();
  const saved = options.saved ?? new Map<string, string>();
  const jdProposalStore = new JdProposalStore();
  const approvalManager = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("not used"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    jdWriter: { createJd: async (input) => {
      if (options.failing?.()) throw new Error("磁盘空间不足");
      saved.set(input.idempotencyKey!, input.title);
      return { id: `jd-${saved.size}`, title: input.title, requirements: [], jdHash: "h" } as unknown as JdRecord;
    } },
    jdProposalStore,
  });
  const { agent } = fauxAgent(responses, {
    approvalManager, tools: [createPrepareJdImportTool(jdProposalStore, approvalManager)] as never });
  const runtime = conversationRuntime(() => ({}), store);
  AgentContextFactory.prototype.create = function (this: unknown, id: string) {
    const context = contextFor(agent, { jdProposalStore, approvalManager, matchReportStore: { listAll: () => [] } });
    (this as { dependencies: { events: { subscribe(id: string, context: object): void } } })
      .dependencies.events.subscribe(id, context);
    return context as never;
  };
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  registerConversationAgentIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    {} as never, async () => ({
      conversations: store, agent: runtime, agentHarness: { tasks: { list: async () => [] } },
    }) as never, {} as never,
  );
  const open = (id: string) => handlers.get("conversations:get")!({}, id) as Promise<ConversationDetail>;
  const cards = (id: string) =>
    handlers.get("agent:pending-approvals")!({}, id) as Promise<DesktopApprovalRequest[]>;
  const title = async (id: string) => (await cards(id)).map(({ preview }) => preview?.summary[0]?.value);
  const decide = async (id: string, decision: "accept" | "reject") =>
    runtime.resolveApproval(id, (await cards(id))[0]!.id, { type: decision });
  return { store, runtime, agent, open, cards, title, decide, saved };
}

async function threeJobs(app: ReturnType<typeof launch>): Promise<string> {
  const { id } = await app.store.create();
  await app.runtime.prompt({ conversationId: id, text: POSTING });
  return id;
}

test("every job of a message gets its card, one after the other", async () => {
  const app = launch([prepare(FRONTEND, BACKEND, QA), reply("共 3 个岗位，请逐个确认。"), reply("已保存。"), reply("已保存。")]);
  const id = await threeJobs(app);
  assert.deepEqual(await app.title(id), ["前端工程师"], "the first card stays, the others wait");
  const [first] = await app.cards(id);
  assert.equal(first!.preview?.summary.some(({ value }) => value.includes("后端")), false);

  const detail = await app.decide(id, "accept");
  assert.deepEqual([...app.saved.values()], ["前端工程师"]);
  assert.deepEqual(await app.title(id), ["后端工程师"]);
  assert.equal(detail.lastRun?.awaitingApproval, true);
  const [second] = await app.cards(id);
  assert.deepEqual(second!.preview?.summary.find(({ label }) => label === "后面还有"),
    { label: "后面还有", value: "测试工程师" });

  await app.decide(id, "reject");
  assert.deepEqual(await app.title(id), ["测试工程师"]);
  await app.decide(id, "accept");
  assert.deepEqual([...app.saved.values()], ["前端工程师", "测试工程师"]);
  assert.deepEqual(await app.title(id), []);
});

test("jobs that wait survive a restart, and a decided one does not come back", async () => {
  const first = launch([prepare(FRONTEND, BACKEND), prepare(QA), reply("请逐个确认。"), reply("已保存。")]);
  const id = await threeJobs(first);
  await first.decide(id, "accept");

  const second = launch([reply("已保存。")], { saved: first.saved });
  const detail = await second.open(id);
  assert.equal(detail.lastRun?.status, "completed", "nothing is announced as lost: the card is back");
  assert.deepEqual(await second.title(id), ["后端工程师"]);
  await second.decide(id, "accept");

  const third = launch([reply("已保存。")], { saved: first.saved });
  assert.deepEqual(await third.title(id), ["测试工程师"]);
  await third.decide(id, "accept");
  assert.deepEqual([...first.saved.values()], ["前端工程师", "后端工程师", "测试工程师"]);

  const last = launch([]);
  assert.deepEqual(await last.title(id), []);
  assert.equal((await last.open(id)).lastRun?.status, "completed");
});

test("a job that could not be saved stays, with the same identity, and is offered again", async () => {
  let full = true;
  const app = launch([prepare(FRONTEND, BACKEND), reply("请逐个确认。"), reply("已保存。")], { failing: () => full });
  const id = await threeJobs(app);
  await app.decide(id, "accept");
  assert.deepEqual(await app.title(id), ["前端工程师"]);
  full = false;
  await app.decide(id, "accept");
  assert.deepEqual([...app.saved.values()], ["前端工程师"]);
  assert.deepEqual(await app.title(id), ["后端工程师"]);
});

test("an answer in the user's own words corrects its job and keeps the others", async () => {
  const app = launch([prepare(FRONTEND, BACKEND), reply("请逐个确认。"),
    prepare({ ...FRONTEND, title: "高级前端工程师" }), reply("已改好，请确认。"), reply("已保存。")]);
  const id = await threeJobs(app);
  await app.runtime.resolveApproval(id, (await app.cards(id))[0]!.id, { type: "custom", text: "名称改成高级前端工程师" });
  assert.deepEqual(await app.title(id), ["高级前端工程师"]);
  await app.decide(id, "accept");
  assert.deepEqual(await app.title(id), ["后端工程师"]);
});

test("a correction replaces a waiting job, and two jobs of one text are two jobs", async () => {
  const app = launch([
    prepare(job("前端工程师", "React", POSTING), job("后端工程师", "Go", POSTING)),
    prepare({ ...job("后端工程师", "Go", POSTING), title: "后端开发工程师" }), reply("请逐个确认。"), reply("已保存。"),
  ]);
  const id = await threeJobs(app);
  assert.deepEqual(await app.title(id), ["前端工程师"]);
  await app.decide(id, "accept");
  assert.deepEqual(await app.title(id), ["后端开发工程师"]);
  await app.decide(id, "reject");
  assert.deepEqual(await app.title(id), []);
});

test("an unreadable waiting job costs that job only, and the new texts are in English", async () => {
  const { readUndecidedJobs } = await import("../src/jd/undecided-jobs.js");
  const { knownTexts } = await import("../src/desktop/renderer/src/i18n/locale.js");
  const store = new JdProposalStore();
  let stored: unknown;
  store.onChange = (jobs) => { stored = JSON.parse(JSON.stringify(jobs)); };
  store.create("原文", "前端工程师", null, null, [{ clientId: "req-1", text: "要求 React", category: "skill",
    importance: "high", keywords: ["React"], v2Importance: "must_have", v2Category: null }],
    { kind: "browser", url: "https://jobs.example/1" }, { duplicate: { jdId: "jd-9", title: "前端工程师", company: null, reason: "same_url" } });
  store.wait(["另一份原文", "后端工程师", null, null, []]);
  const jobs = readUndecidedJobs(stored);
  assert.deepEqual(jobs, stored);
  assert.deepEqual(readUndecidedJobs([{ ...jobs[0], sourceKind: "?" }, null, jobs[1]]), [jobs[1]]);
  assert.deepEqual(readUndecidedJobs(undefined), []);
  assert.ok(knownTexts()["后面还有"]);
});

test("jobs that only look alike are not taken for one: none is replaced unseen", async () => {
  const bare = (rawText: string, ...texts: string[]) => ({ title: "产品经理", rawText,
    requirements: texts.map((text) => ({ text, category: "skill", importance: "high" as const, keywords: [] })) });
  // Postings copied without the name of the company, for the same kind of job.
  const app = launch([prepare(bare("负责支付产品，三年以上经验。", "三年以上经验"),
    bare("负责海外增长，英语流利。", "英语流利")), reply("请逐个确认。"), reply("已保存。"), reply("已保存。")]);
  const id = await threeJobs(app);
  await app.decide(id, "accept");
  assert.deepEqual(await app.title(id), ["产品经理"]);
  await app.decide(id, "accept");
  assert.equal(app.saved.size, 2);

  // One text with two jobs, which both ask for a degree.
  const degree = { text: "本科及以上学历", category: "education", importance: "high" as const, keywords: [] };
  const both = [job("前端工程师", "React", POSTING), job("后端工程师", "Go", POSTING)]
    .map((item) => ({ ...item, requirements: [...item.requirements, degree] }));
  const text = launch([prepare(...both), reply("请逐个确认。"), reply("已保存。")]);
  const chat = await threeJobs(text);
  assert.deepEqual(await text.title(chat), ["前端工程师"]);
  await text.decide(chat, "accept");
  assert.deepEqual(await text.title(chat), ["后端工程师"]);
});
