import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import type { AgentMessage, AgentTool } from "@earendil-works/pi-agent-core";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import type { CooltoAgent } from "../src/agent/coolto-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { sanitizeAgentMessagesForPersistence } from "../src/agent/persistence-policy.js";
import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { historyForServer, thinkingReplay } from "../src/agent/provider-thinking-replay.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createToolRegistry } from "../src/tools/registry.js";
import { clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { smallWindow } from "./support/small-window-model.js";
import { THINKING_SERVICES, thinkingService, type ThinkingServiceName } from "./support/thinking-services.js";

const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const names = Object.keys(THINKING_SERVICES) as ThinkingServiceName[];
const lookup = { name: "lookup", label: "lookup", description: "lookup",
  parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  execute: async (_id: string, args: unknown) => ({ content: [{ type: "text", text: `found ${JSON.stringify(args)}` }], details: undefined }),
} as unknown as AgentTool;
const look = (query: string) => ({ calls: [{ name: "lookup", args: { query } }] });

function chat(name: ThinkingServiceName, options: { history?: AgentMessage[]; tools?: AgentTool[]; approvals?: ApprovalManager;
  service?: ReturnType<typeof thinkingService> } = {}) {
  const service = options.service ?? thinkingService(name);
  const { address, model } = service.rule;
  const deps = createOpenAiCompatibleDependencies(model, address, () => "test-key");
  const agent = createCooltoAgent({ systemPrompt: "SYSTEM", tools: options.tools ?? [lookup], thinkingLevel: "high",
    ...(options.approvals ? { approvalManager: options.approvals } : {}) }, deps);
  if (options.history) agent.replaceMessages(options.history);
  return { service, agent, deps, address,
    ask: async (text: string, ...answers: Parameters<typeof mock.answer>) => {
      mock.answer(...answers);
      await mock.at(address, () => agent.prompt(text));
      assert.equal(agent.runStopError, undefined, service.refusals.join("; "));
    } };
}
/** What is saved to disk and read again by the next start of the app. */
const restarted = (agent: CooltoAgent): AgentMessage[] =>
  JSON.parse(JSON.stringify(sanitizeAgentMessagesForPersistence(agent.getMessages()))) as AgentMessage[];
const sentReasoning = (field: string) => (mock.requests.at(-1)!.body.messages as Array<Record<string, unknown>>)
  .filter((message) => message.role === "assistant" && message[field]).length;

for (const name of names) {
  test(`reasoning goes back as ${name} asks, over tool loops, turns and a restart`, async () => {
    const first = chat(name);
    const { answer } = first.service;
    await first.ask("查两次", answer(look("a")), answer(look("b")), answer({ text: "查到了。" }));
    await first.ask("再查", answer(look("c")), answer({ text: "好了。" }));
    assert.equal(sentReasoning(first.service.field), first.service.rule.wants === "all" ? 4 : 1);
    const deps = createOpenAiCompatibleDependencies(first.service.rule.model, first.address, () => "test-key");
    const next = createCooltoAgent({ systemPrompt: "SYSTEM", tools: [lookup], thinkingLevel: "high" }, deps);
    next.replaceMessages(restarted(first.agent));
    mock.answer(answer(look("d")), answer({ text: "继续。" }));
    await mock.at(first.address, () => next.prompt("重启后继续"));
    assert.equal(next.runStopError, undefined);
    assert.equal(sentReasoning(first.service.field), first.service.rule.wants === "all" ? 6 : 1);
    assert.deepEqual(first.service.refusals, []);
  });

  test(`after an approval the chat goes on: ${name}`, async () => {
    const executors = new ActionExecutorRegistry();
    executors.register("test.write", { execute: async () => ({ summary: "已保存" }) });
    const approvals = new ApprovalManager(new ApprovalStore(), executors);
    const propose = { name: "propose_note", label: "propose", description: "propose a note",
      parameters: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
      execute: async (_id: string, args: { title: string }) => {
        const request = await approvals.request({ actionType: "test.write", scopeKey: args.title, risk: "write",
          title: "写入", description: "写入", preview: { summary: [] } }, args);
        return { content: [{ type: "text", text: `waiting ${request.id}` }], details: undefined, terminate: true };
      } } as unknown as AgentTool;
    const talk = chat(name, { approvals, tools: [propose] });
    await talk.ask("记一下", talk.service.answer({ calls: [{ name: "propose_note", args: { title: "订单系统" } }] }));
    mock.answer(talk.service.answer({ text: "已经记下了。" }));
    await mock.at(talk.address, () => talk.agent.resolveApproval(talk.agent.getPendingApprovals()[0]!.id, { type: "accept" }));
    await talk.ask("谢谢", talk.service.answer({ text: "不客气。" }));
    assert.deepEqual(talk.service.refusals, []);
  });

  test(`a resume is written with reasoning kept: ${name}`, async () => {
    const store = new ResumeWorkspaceStore();
    const tools = createToolRegistry({ agentOrchestrated: {
      snapshotBuilder: createWorkspaceSnapshotBuilder(), compiler: new FixtureResumeCompiler(), store } });
    const talk = chat(name, { tools });
    const { answer } = talk.service;
    const candidate = (seen: string) => /resume-workspace-[0-9a-f-]+/u.exec(seen)![0];
    await talk.ask("生成一页针对性简历",
      answer({ calls: [{ name: "create_resume_workspace", args: { jdId: "jd-1", language: "zh-CN",
        experiences: [{ experienceId: "edu-1" }, { experienceId: "work-1", tier: "secondary" }] } }] }),
      answer((seen) => ({ calls: [{ name: "apply_resume_content", args: { candidateId: candidate(seen), expectedRevision: 0,
        workUnits: [{ itemId: "item-work-1", units: [
          { label: "数据清洗", kind: "responsibility", evidenceIds: ["work-1:0:19"] },
          { label: "周度报表", kind: "report", evidenceIds: ["work-1:19:33"] },
          { label: "异常检查", kind: "responsibility", evidenceIds: ["work-1:33:50"] }] }] } }] })),
      answer((seen) => {
        const units = [...new Set(seen.match(/work-unit-[0-9a-f]+/gu))];
        return { calls: [{ name: "apply_resume_content", args: { candidateId: candidate(seen), expectedRevision: 1,
          items: [{ itemId: "item-work-1", bullets: [
            { text: "使用 Python 清洗运营数据产品", origin: "grounded", evidenceIds: ["work-1:0:19"], workUnitIds: [units[0]], requirementIds: ["req-1"] },
            { text: "为 3 个团队建立周度报表", origin: "grounded", evidenceIds: ["work-1:19:33"], workUnitIds: [units[1]], requirementIds: ["req-1"] }] }] } }] };
      }),
      answer({ text: "简历已生成。" }));
    assert.equal(store.latest()?.revision, 2);
    await talk.ask("谢谢", answer({ text: "不客气。" }));
    assert.deepEqual(talk.service.refusals, []);
  });

  test(`a summarized chat goes on: ${name}`, async () => {
    const talk = chat(name);
    const { answer } = talk.service;
    await talk.ask("x".repeat(80_000), answer(look("a")), answer({ text: "记下了。" }));
    mock.requests.length = 0;
    mock.answer(answer({ text: "目标：投递后端岗位。" }));
    assert.equal(await mock.at(talk.address, () => maybeCompactAgentContext(talk.agent, {
      ...(talk.deps.models ? { models: talk.deps.models } : {}), model: smallWindow(talk.deps.model, talk.agent) })), true);
    assert.equal(mock.requests.some((request) => request.rawBody.includes(`[${name} 思考`)), false, "a summary needs no reasoning");
    await talk.ask("继续", answer(look("b")), answer({ text: "继续。" }));
    assert.deepEqual(talk.service.refusals, []);
  });
}

test("a chat that moves to another service takes no reasoning along, and gets its own back on return", async () => {
  const deepseek = chat("deepseek");
  await deepseek.ask("查", deepseek.service.answer(look("a")), deepseek.service.answer({ text: "查到了。" }));
  let history = restarted(deepseek.agent);
  for (const name of ["moonshot", "ark", "openrouter", "qianfan"] as const) {
    const other = chat(name, { history });
    await other.ask(`换到 ${name}`, other.service.answer(look(name)), other.service.answer({ text: "好。" }));
    // Kimi-like services refuse a call without the field once; the app adds an empty one and remembers.
    assert.equal(other.service.refusals.every((refusal) => refusal.includes("is missing")), true, other.service.refusals.join("; "));
    history = restarted(other.agent);
  }
  const back = chat("deepseek", { history, service: deepseek.service });
  await back.ask("换回来", back.service.answer({ text: "好。" }));
  assert.deepEqual(back.service.refusals, []);
  assert.equal(sentReasoning("reasoning_content") > 0 && (mock.requests.at(-1)!.body.messages as Array<{ reasoning_content?: string }>)
    .filter((message) => message.reasoning_content?.startsWith("[deepseek 思考")).length, 2, "its own two, unchanged");
});

test("each service is asked for what its pages say, and the others get none", () => {
  const scope = (address: string, model: string) => thinkingReplay(address, model);
  assert.equal(scope("https://api.moonshot.ai/v1", "kimi-k2.6"), "all");
  assert.equal(scope("https://api.z.ai/api/paas/v4", "glm-5.4"), "all");
  assert.equal(scope("https://dashscope.aliyuncs.com/compatible-mode/v1", "kimi-k3"), "all");
  assert.equal(scope("https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen3.8-max"), "none");
  assert.equal(scope("https://openrouter.ai/api/v1", "anthropic/claude-sonnet-5"), "none");
  for (const address of ["https://api.openai.com/v1", "https://api.anthropic.com/v1", "http://localhost:11434/v1",
    "https://generativelanguage.googleapis.com/v1beta/openai", "https://relay.example/v1"]) {
    assert.equal(scope(address, "kimi-k3"), "none", address);
  }
});

test("saved answers without a mark, and answers of the same server's other model", () => {
  const deepseek = createOpenAiCompatibleDependencies("deepseek-v4-pro", "https://api.deepseek.com").model;
  const answer = (extra: object) => ({ role: "assistant" as const, api: "openai-completions" as const, stopReason: "stop" as const,
    provider: "deepseek", model: "deepseek-v4-flash", timestamp: 1, usage: {} as never,
    content: [{ type: "thinking" as const, thinking: "想", thinkingSignature: "reasoning_content" },
      { type: "toolCall" as const, id: "c", name: "lookup", arguments: {}, thoughtSignature: "{}" }], ...extra });
  const [old, relayed, other] = historyForServer([answer({}), answer({ provider: "openai-compatible" }),
    answer({ thinkingFrom: "relay.example" })], deepseek) as Array<ReturnType<typeof answer>>;
  assert.deepEqual([old!.content.length, old!.model], [2, "deepseek-v4-pro"]);
  assert.equal(relayed!.content.length, 1, "nobody can tell who wrote it");
  assert.equal(other!.content.length, 1);
  assert.equal("thoughtSignature" in other!.content[0]!, false);
});
