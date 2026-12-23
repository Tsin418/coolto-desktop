import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { createToolRegistry } from "../src/tools/registry.js";
import { clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { assertSoundHistory } from "./support/provider-replay-chat.js";
import { ADDRESSES, replay, SERVICES, type ServiceName, type Turn } from "./support/provider-replays.js";
import { smallWindow } from "./support/small-window-model.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";

// The flows in which a lost, doubled or damaged answer costs the user most, once in the
// wire format of every service (replays written from documentation, not the services themselves).
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });

const THOUGHT = "先核对材料，再动笔。";
const names = Object.keys(SERVICES) as ServiceName[];
/** The next turn may depend on what the tools answered. */
const turn = (service: ServiceName, next: (seen: string) => Turn): MockAnswer => (request, response) =>
  replay(service, { reasoning: THOUGHT, ...next(JSON.stringify(request.body.messages)) })(request, response);
const candidate = (seen: string) => /resume-workspace-[0-9a-f-]+/u.exec(seen)![0];

for (const service of names) {
  test(`resume generation: ${service}`, async () => {
    const store = new ResumeWorkspaceStore();
    const compiler = new FixtureResumeCompiler();
    const agent = createCooltoAgent({ tools: createToolRegistry({ agentOrchestrated: {
      snapshotBuilder: createWorkspaceSnapshotBuilder(), compiler, store } }) },
    createOpenAiCompatibleDependencies("some-model", ADDRESSES[service], () => "test-key"));
    let live = "";
    agent.subscribe((event) => { if (event.type === "message.delta") live += event.text; });
    mock.answer(
      turn(service, () => ({ calls: [{ name: "create_resume_workspace", args: { jdId: "jd-1", language: "zh-CN",
        experiences: [{ experienceId: "edu-1" }, { experienceId: "work-1", tier: "secondary" }] } }] })),
      turn(service, (seen) => ({ calls: [{ name: "apply_resume_content", args: { candidateId: candidate(seen), expectedRevision: 0,
        workUnits: [{ itemId: "item-work-1", units: [
          { label: "数据清洗", kind: "responsibility", evidenceIds: ["work-1:0:19"] },
          { label: "周度报表", kind: "report", evidenceIds: ["work-1:19:33"] },
          { label: "异常检查", kind: "responsibility", evidenceIds: ["work-1:33:50"] }] }] } }] })),
      turn(service, (seen) => {
        const units = [...new Set(seen.match(/work-unit-[0-9a-f]+/gu))];
        return { calls: [{ name: "apply_resume_content", args: { candidateId: candidate(seen), expectedRevision: 1,
          items: [{ itemId: "item-work-1", bullets: [
            { text: "使用 Python 清洗运营数据产品", origin: "grounded", evidenceIds: ["work-1:0:19"], workUnitIds: [units[0]], requirementIds: ["req-1"] },
            { text: "为 3 个团队建立周度报表", origin: "grounded", evidenceIds: ["work-1:19:33"], workUnitIds: [units[1]], requirementIds: ["req-1"] }] }] } }] };
      }),
      turn(service, () => ({ text: "简历已生成。" })),
    );
    await mock.at(ADDRESSES[service], () => agent.prompt("生成一页针对性简历"));
    assert.equal(agent.runStopError, undefined);
    assert.equal(store.latest()?.revision, 2, "every write arrived, and arrived once");
    assert.match(JSON.stringify(store.latest()), /使用 Python 清洗运营数据产品/u);
    assert.doesNotMatch(live, /think|先核对|\{/u);
    assertSoundHistory(mock);
  });

  test(`approval: ${service}`, async () => {
    const written: unknown[] = [];
    const executors = new ActionExecutorRegistry();
    executors.register("test.write", { execute: async ({ payload }: { payload: unknown }) => { written.push(payload); return { summary: "已保存" }; } });
    const approvals = new ApprovalManager(new ApprovalStore(), executors);
    const propose = { name: "propose_note", label: "propose", description: "propose a note",
      parameters: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
      execute: async (_id: string, args: { title: string }) => {
        const request = await approvals.request({ actionType: "test.write", scopeKey: args.title, risk: "write",
          title: "写入", description: "写入", preview: { summary: [] } }, args);
        return { content: [{ type: "text", text: `waiting ${request.id}` }], details: undefined, terminate: true };
      } };
    const agent = createCooltoAgent({ approvalManager: approvals, tools: [propose] as never },
      createOpenAiCompatibleDependencies("some-model", ADDRESSES[service], () => "test-key"));
    mock.answer(turn(service, () => ({ calls: [{ name: "propose_note", args: { title: "订单系统" } }] })));
    await mock.at(ADDRESSES[service], () => agent.prompt("记一下"));
    assert.equal(agent.runStopError, undefined);
    const [card, ...others] = agent.getPendingApprovals();
    assert.ok(card);
    assert.deepEqual([others.length, written.length], [0, 0], "one card, and nothing written before the user agrees");
    mock.answer(turn(service, () => ({ text: "已经记下了。" })));
    await mock.at(ADDRESSES[service], () => agent.resolveApproval(card.id, { type: "accept" }));
    assert.deepEqual(written, [{ title: "订单系统" }]);
    mock.answer(turn(service, () => ({ text: "不客气。" })));
    await mock.at(ADDRESSES[service], () => agent.prompt("谢谢"));
    assert.equal(agent.runStopError, undefined);
    assert.equal(written.length, 1);
    assertSoundHistory(mock);
  });

  test(`a long chat is summarized and goes on: ${service}`, async () => {
    const deps = createOpenAiCompatibleDependencies("some-model", ADDRESSES[service], () => "test-key");
    const agent = createCooltoAgent({ tools: [] }, deps);
    agent.replaceMessages([{ role: "user", content: [{ type: "text", text: "x".repeat(80_000) }], timestamp: 1 }]);
    mock.answer(turn(service, () => ({ text: "目标：投递后端岗位。" })));
    assert.equal(await mock.at(ADDRESSES[service], () => maybeCompactAgentContext(agent, {
      ...(deps.models ? { models: deps.models } : {}), model: smallWindow(deps.model, agent),
    })), true);
    const summary = JSON.stringify(agent.getMessages()[0]);
    assert.match(summary, /目标：投递后端岗位。/u);
    assert.doesNotMatch(summary, /think|先核对/u);
    mock.answer(turn(service, () => ({ text: "继续。" })));
    await mock.at(ADDRESSES[service], () => agent.prompt("继续"));
    assert.equal(agent.runStopError, undefined);
  });
}
