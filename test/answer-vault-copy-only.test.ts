import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from
  "../src/agent-task/agent-harness-state-repository.js";
import { isCopyOnlyAnswer } from "../src/agent-task/answer-vault-copy-only.js";
import { createAnswerVaultApprovalExecutor } from "../src/agent-task/answer-vault-approval-executor.js";
import { ANSWER_VAULT_UPSERT_ACTION } from "../src/agent-task/answer-vault-approval.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import type { AnswerVaultWriteInputV1 } from "../src/agent-task/answer-vault-types.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { AnswerDraftService } from "../src/desktop/main/answers/answer-draft-service.js";
import { listAnswers, saveAnswer } from "../src/desktop/main/answers/answers-ipc.js";
import { createAnswerVaultTools } from "../src/tools/answer-vault-tools.js";

const COPY_ONLY: Array<[string, string]> = [
  ["籍贯", "山东济南"], ["户口所在地", "北京市海淀区"], ["政治面貌", "中共党员"], ["年龄", "25"],
  ["紧急联系人及电话", "张三 13800000000"], ["Emergency contact", "Li, 555-0100"],
  ["请做自我介绍", "我今年 25 岁，做过三年后端。"],
];
const NEVER: Array<[string, string]> = [
  ["健康状况", "良好"], ["是否有重大疾病史", "无"], ["Do you have any medical condition?", "No"],
  ["请做自我介绍", "我患有哮喘，但不影响工作。"], ["宗教信仰", "无"], ["残疾情况", "无"],
];

function setup() {
  const store = new AnswerVaultStore("owner-1",
    new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()));
  const executors = new ActionExecutorRegistry();
  executors.register(ANSWER_VAULT_UPSERT_ACTION, createAnswerVaultApprovalExecutor(store));
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const tools = new Map(createAnswerVaultTools({ store, approvals }).map((tool) => [tool.name, tool]));
  return { store, approvals, tools };
}
const input = ([questionKey, value]: [string, string]): AnswerVaultWriteInputV1 =>
  ({ category: "other", questionKey, value, scopeDomains: [] });

test("health and religion are kept neither from the page nor from the assistant", async () => {
  const { store, tools } = setup();
  for (const pair of NEVER) {
    await assert.rejects(async () => saveAnswer(store, { category: "other", question: pair[0], answer: pair[1] }), /不会保存/u, pair[0]);
    await assert.rejects(tools.get("prepare_answer_vault_entry")!.execute("c", input(pair)), /不会保存/u, pair[0]);
  }
  await saveAnswer(store, { category: "other", question: "疾病预测项目做了什么", answer: "搭了特征服务。" });
  assert.equal((await store.all()).length, 1, "a subject of work is not the user's health");
});

test("hometown, household, politics, age and emergency contacts are the user's to type and to copy only", async () => {
  const { store, approvals, tools } = setup();
  for (const [question, answer] of COPY_ONLY) {
    await assert.rejects(tools.get("prepare_answer_vault_entry")!.execute("c", input([question, answer])), /只能由你自己/u, question);
    await saveAnswer(store, { category: "other", question, answer });
  }
  assert.deepEqual(approvals.listPending(), []);
  assert.deepEqual((await listAnswers(store)).map(({ copyOnly }) => copyOnly), COPY_ONLY.map(() => true));

  // Nothing of them reaches the model: not the list, not by category, not as an answer to remove.
  for (const query of [{}, { category: "other" }, { domain: "jobs.example.com" }]) {
    const read = await tools.get("get_answer_vault")!.execute("c", query);
    assert.deepEqual(JSON.parse((read.content[0] as { text: string }).text), { answers: [] });
    assert.deepEqual(read.details, { entries: [] });
  }
  const [first] = await store.all();
  await assert.rejects(tools.get("prepare_answer_vault_removal")!.execute("c", { answerId: first!.id }), /没有找到/u);
});

test("an answer kept by an earlier version that is refused now is not read either", async () => {
  const persistence = new MemoryAgentHarnessStatePersistence();
  const repository = new AgentHarnessStateRepository("owner-1", persistence);
  const store = new AnswerVaultStore("owner-1", repository);
  await store.save({ ...input(["期望城市", "杭州"]), confirmedAt: new Date().toISOString() });
  await repository.update((state) => { state.answerVault[0]!.questionKey = "健康状况"; });
  assert.equal((await store.all()).length, 1, "it stays for the user to delete");
  assert.deepEqual(await store.list(), []);
});

test("no model is asked to draft an answer to such a question", async () => {
  const drafts = new AnswerDraftService({} as never, async () => ({}) as never, async () => { throw new Error("asked"); });
  await assert.rejects(drafts.draft({ category: "other", question: "你的政治面貌" }), /只能由你自己/u);
  await assert.rejects(drafts.draft({ category: "other", question: "你的健康状况" }), /不会保存/u);
});

test("a fact about the users of a product is not a fact about the applicant", async () => {
  const { store } = setup();
  for (const answer of ["我负责的产品目标用户年龄在 20 到 30 岁之间。", "做过户籍为核心字段的政务系统。", "做过患病风险预测模型。"]) {
    await saveAnswer(store, { category: "other", question: `项目经历 ${answer.length}`, answer });
  }
  assert.equal((await store.list()).length, 3);
  for (const answer of ["我的籍贯是山东。", "本科毕业，政治面貌：中共党员", "现户籍在北京"]) {
    assert.equal(isCopyOnlyAnswer({ question: "自我介绍", answer }), true, answer);
  }
});
