import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from
  "../src/agent-task/agent-harness-state-repository.js";
import { createAnswerVaultApprovalExecutor, createAnswerVaultRemovalExecutor } from
  "../src/agent-task/answer-vault-approval-executor.js";
import { ANSWER_VAULT_REMOVE_ACTION, ANSWER_VAULT_UPSERT_ACTION } from
  "../src/agent-task/answer-vault-approval.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { createAnswerVaultTools } from "../src/tools/answer-vault-tools.js";

// Answers could be saved and changed, but nothing in the app could delete one.
async function setup() {
  const store = new AnswerVaultStore("owner-1",
    new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()));
  const executors = new ActionExecutorRegistry();
  executors.register(ANSWER_VAULT_UPSERT_ACTION, createAnswerVaultApprovalExecutor(store));
  executors.register(ANSWER_VAULT_REMOVE_ACTION, createAnswerVaultRemovalExecutor(store));
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const save = (questionKey: string, value: string, scopeDomains: string[] = []) => store.upsert({
    category: "salary_range", questionKey, value, scopeDomains, confirmedAt: new Date().toISOString() });
  const salary = await save("期望薪资", "40K");
  await save("期望薪资", "45K", ["jobs.example.com"]);
  const tool = createAnswerVaultTools({ store, approvals })
    .find(({ name }) => name === "prepare_answer_vault_removal")!;
  return { store, approvals, salary, tool };
}

test("an answer is deleted only after the user accepts, and only that one", async () => {
  const { store, approvals, salary, tool } = await setup();
  await tool.execute("call-1", { answerId: salary.id });
  const [card] = approvals.listPending();
  assert.deepEqual(card!.preview.summary.map(({ value }) => value),
    ["期望薪资", "期望薪资", "40K", "所有已授权站点"]);
  assert.equal((await store.all()).length, 2);

  await approvals.resolve(card!.id, { type: "accept" });
  assert.deepEqual((await store.all()).map(({ value }) => value), ["45K"]);
});

test("a declined or unknown deletion changes nothing", async () => {
  const { store, approvals, salary, tool } = await setup();
  await tool.execute("call-1", { answerId: salary.id });
  await approvals.resolve(approvals.listPending()[0]!.id, { type: "reject" });
  await assert.rejects(tool.execute("call-2", { answerId: "missing" }), /没有找到这条常用回答/u);
  assert.equal((await store.all()).length, 2);
});
