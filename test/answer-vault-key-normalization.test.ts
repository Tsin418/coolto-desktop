import assert from "node:assert/strict";
import test from "node:test";

import { emptyAgentHarnessState } from "../src/agent-task/agent-harness-state.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { createAnswerVaultApprovalDraft } from "../src/agent-task/answer-vault-approval.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import type { AnswerVaultEntryV1 } from "../src/agent-task/answer-vault-types.js";

function store(persistence = new MemoryAgentHarnessStatePersistence()) {
  return new AnswerVaultStore(
    "owner-1", new AgentHarnessStateRepository("owner-1", persistence),
  );
}

test("re-approving a question with different case, width or trailing punctuation updates it", async () => {
  const vault = store();
  const confirmedAt = new Date().toISOString();
  const write = (questionKey: string, value: string) => vault.upsert({
    category: "salary_range", questionKey, value, scopeDomains: [], confirmedAt,
  });
  await write("Expected salary", "30k");
  await write("expected   SALARY ", "40k");
  await write("Expected salary?", "45k");
  await write("期望薪资:", "30k");
  await write("期望薪资：", "40k");
  await write("期望薪资。", "50k");
  await write("ｅｘｐｅｃｔｅｄ salary", "55k");

  const entries = await vault.list();
  assert.deepEqual(
    entries.map((entry) => [entry.questionKey, entry.value]),
    [["ｅｘｐｅｃｔｅｄ salary", "55k"], ["期望薪资。", "50k"]],
  );
});

test("different questions, categories and site scopes stay separate", async () => {
  const vault = store();
  const confirmedAt = new Date().toISOString();
  await vault.upsert({
    category: "salary_range", questionKey: "Expected salary", value: "30k",
    scopeDomains: [], confirmedAt,
  });
  await vault.upsert({
    category: "salary_range", questionKey: "Expected salary (USD)", value: "$90k",
    scopeDomains: [], confirmedAt,
  });
  await vault.upsert({
    category: "salary_range", questionKey: "expected salary", value: "40k",
    scopeDomains: ["jobs.acme.com"], confirmedAt,
  });
  assert.equal((await vault.list()).length, 2);
  assert.equal((await vault.list({ domain: "jobs.acme.com" })).length, 3);
});

test("approval scope keys match for questions that normalize equal", () => {
  const draft = (questionKey: string) => createAnswerVaultApprovalDraft({
    category: "salary_range", questionKey, value: "40k", scopeDomains: [],
  });
  assert.equal(draft("Expected salary").scopeKey, draft("expected  salary：").scopeKey);
  assert.equal(draft("期望薪资:").scopeKey, draft("期望薪资：").scopeKey);
  assert.notEqual(draft("Expected salary").scopeKey, draft("Current salary").scopeKey);
  assert.equal(
    draft("expected  salary：").preview.summary.find((row) => row.label === "问题")?.value,
    "expected  salary：",
  );
});

test("legacy entries that now normalize equal load safely and keep the newest", async () => {
  const persistence = new MemoryAgentHarnessStatePersistence();
  const state = emptyAgentHarnessState("owner-1");
  const entry = (id: string, questionKey: string, value: string, confirmedAt: string) => ({
    version: 1, id, ownerId: "owner-1", category: "salary_range", questionKey, value,
    scopeDomains: [], source: "user_confirmed", confirmedAt, expiresAt: null,
    contentHash: id.repeat(64).slice(0, 64),
  }) satisfies AnswerVaultEntryV1;
  state.answerVault.push(
    entry("b", "expected salary", "40k", "2026-02-01T00:00:00.000Z"),
    entry("a", "Expected salary", "30k", "2026-01-01T00:00:00.000Z"),
  );
  await persistence.save(state);
  const vault = store(persistence);

  assert.deepEqual((await vault.list()).map((item) => [item.id, item.value]), [["b", "40k"]]);

  await vault.upsert({
    category: "salary_range", questionKey: "Expected Salary:", value: "50k",
    scopeDomains: [], confirmedAt: "2026-03-01T00:00:00.000Z",
  });
  const saved = (await persistence.load())!.answerVault;
  assert.deepEqual(
    saved.map((item) => [item.id, item.questionKey, item.value]),
    [["b", "Expected Salary:", "50k"]],
  );
});
