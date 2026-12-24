import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import type { ConversationDetail, DesktopApprovalRequest } from "../src/desktop/shared/types.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// A second job threw the first away, and it depended on the model remembering it whether the
// user ever saw it again; after a restart none came back. Now all of them share one card.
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
function launch(responses: Parameters<typeof fauxAgent>[0], options: { failing?: (title: string) => boolean; saved?: Map<string, string> } = {}) {
  const store = newConversationStore();
  const saved = options.saved ?? new Map<string, string>();
  const jdProposalStore = new JdProposalStore();
  const approvalManager = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("not used"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    jdWriter: { createJd: async (input) => {
      if (options.failing?.(input.title)) throw new Error("磁盘空间不足");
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
  /** What is on the card: the names of several jobs, or the one job it is about. */
  const titles = async (id: string) => (await cards(id)).flatMap(({ preview }) =>
    preview.items?.some((item) => item.id) ? preview.items.map((item) => item.title) : [preview.summary[0]!.value]);
  /** Ticks what is named, as the card in the window does. */
  const accept = async (id: string, ...wanted: string[]) => {
    const [card] = await cards(id);
    const ticked = (card!.preview.items ?? []).filter((item) => item.id && wanted.includes(item.title));
    return runtime.resolveApproval(id, card!.id,
      { type: "accept", selection: { candidateIds: ticked.map((item) => item.id!) } });
  };
  const reject = async (id: string) => runtime.resolveApproval(id, (await cards(id))[0]!.id, { type: "reject" });
  return { store, runtime, agent, open, cards, titles, accept, reject, saved };
}

async function threeJobs(app: ReturnType<typeof launch>): Promise<string> {
  const { id } = await app.store.create();
  await app.runtime.prompt({ conversationId: id, text: POSTING });
  return id;
}

test("the jobs of a message share one card, and only the ticked ones are saved", async () => {
  const app = launch([prepare(FRONTEND, BACKEND, QA), reply("共 3 个岗位，请勾选。"), reply("已保存。")]);
  const id = await threeJobs(app);
  assert.deepEqual(await app.titles(id), ["前端工程师", "后端工程师", "测试工程师"]);
  assert.equal((await app.cards(id)).length, 1);

  const detail = await app.accept(id, "前端工程师", "测试工程师");
  assert.deepEqual([...app.saved.values()], ["前端工程师", "测试工程师"]);
  assert.deepEqual(await app.titles(id), [], "what was not ticked is declined");
  assert.equal(detail.lastRun?.status, "completed");
  const cards = (await app.open(id)).jdArtifacts;
  assert.deepEqual(cards?.map(({ title, status, jdId }) => [title, status, jdId]),
    [["前端工程师", "saved", "jd-1"], ["测试工程师", "saved", "jd-2"]]);
});

test("declining the card declines all its jobs, and accepting nothing saves nothing", async () => {
  const app = launch([prepare(FRONTEND, BACKEND), reply("请勾选。")]);
  const id = await threeJobs(app);
  await app.accept(id);
  assert.equal(app.saved.size, 0);
  assert.deepEqual(await app.titles(id), ["前端工程师", "后端工程师"], "the card is back");
  await app.reject(id);
  assert.deepEqual(await app.titles(id), []);
  assert.equal(app.saved.size, 0);
});

test("undecided jobs survive a restart, and decided ones do not come back", async () => {
  const first = launch([prepare(FRONTEND), prepare(BACKEND), reply("请勾选。")]);
  const id = await threeJobs(first);

  const second = launch([reply("已保存。")], { saved: first.saved });
  const detail = await second.open(id);
  assert.equal(detail.lastRun?.status, "completed", "nothing is announced as lost: the card is back");
  assert.deepEqual(await second.titles(id), ["前端工程师", "后端工程师"]);
  await second.accept(id, "后端工程师");
  assert.deepEqual([...first.saved.values()], ["后端工程师"]);

  const last = launch([]);
  assert.deepEqual(await last.titles(id), []);
  assert.equal((await last.open(id)).lastRun?.status, "completed");
});

test("a job that could not be saved stays, with the same identity, and is offered again", async () => {
  let broken = "后端工程师";
  const app = launch([prepare(FRONTEND, BACKEND), reply("请勾选。"), reply("有一个没保存成功。"), reply("已保存。")],
    { failing: (title) => title === broken });
  const id = await threeJobs(app);
  const [before] = await app.cards(id);
  await app.accept(id, "前端工程师", "后端工程师");
  assert.deepEqual([...app.saved.values()], ["前端工程师"]);
  assert.deepEqual(await app.titles(id), ["后端工程师"]);
  const said = (await app.open(id)).approvalResults?.at(-1);
  assert.equal(said?.text, "已保存到这台电脑的岗位：「前端工程师」。没有保存成功的岗位：「后端工程师」。");
  broken = "";
  await app.accept(id);
  assert.deepEqual([...app.saved.values()], ["前端工程师", "后端工程师"]);
  assert.equal([...app.saved.keys()][1], before!.preview.items![1]!.id, "one job is saved under one key");
});

test("an answer in the user's own words corrects its job and keeps the others", async () => {
  const app = launch([prepare(FRONTEND, BACKEND), reply("请勾选。"),
    prepare({ ...FRONTEND, title: "高级前端工程师" }), reply("已改好，请确认。")]);
  const id = await threeJobs(app);
  await app.runtime.resolveApproval(id, (await app.cards(id))[0]!.id, { type: "custom", text: "名称改成高级前端工程师" });
  assert.deepEqual(await app.titles(id), ["高级前端工程师", "后端工程师"]);
});

test("a correction replaces its job, and two jobs of one text are two jobs", async () => {
  const app = launch([
    prepare(job("前端工程师", "React", POSTING), job("后端工程师", "Go", POSTING)),
    prepare({ ...job("后端工程师", "Go", POSTING), title: "后端开发工程师" }), reply("请勾选。"),
  ]);
  const id = await threeJobs(app);
  assert.deepEqual(await app.titles(id), ["前端工程师", "后端开发工程师"]);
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
  assert.ok(knownTexts()["保存多个岗位"]);
});

test("jobs that only look alike are not taken for one: none is replaced unseen", async () => {
  const bare = (rawText: string, ...texts: string[]) => ({ title: "产品经理", rawText,
    requirements: texts.map((text) => ({ text, category: "skill", importance: "high" as const, keywords: [] })) });
  // Postings copied without the name of the company, for the same kind of job.
  const app = launch([prepare(bare("负责支付产品，三年以上经验。", "三年以上经验"),
    bare("负责海外增长，英语流利。", "英语流利")), reply("请勾选。"), reply("已保存。")]);
  const id = await threeJobs(app);
  await app.accept(id, "产品经理");
  assert.equal(app.saved.size, 2);

  // One text with two jobs, which both ask for a degree.
  const degree = { text: "本科及以上学历", category: "education", importance: "high" as const, keywords: [] };
  const both = [job("前端工程师", "React", POSTING), job("后端工程师", "Go", POSTING)]
    .map((item) => ({ ...item, requirements: [...item.requirements, degree] }));
  const text = launch([prepare(...both), reply("请勾选。")]);
  assert.deepEqual(await text.titles(await threeJobs(text)), ["前端工程师", "后端工程师"]);
});
