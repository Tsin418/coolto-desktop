import assert from "node:assert/strict";
import test from "node:test";

import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import type { AnswerVaultEntryV1 } from "../src/agent-task/answer-vault-types.js";
import { createAnswerVaultTools } from "../src/tools/answer-vault-tools.js";

async function seededVault() {
  const vault = new AnswerVaultStore(
    "owner-1",
    new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()),
  );
  const confirmedAt = new Date().toISOString();
  await vault.upsert({
    category: "salary_range", questionKey: "Expected salary", value: "400k",
    scopeDomains: ["jobs.acme.com"], confirmedAt,
  });
  await vault.upsert({
    category: "work_authorization", questionKey: "Authorized to work in Canada?",
    value: "Yes", scopeDomains: [], confirmedAt,
  });
  return vault;
}

async function readTool(vault: AnswerVaultStore, args: Record<string, unknown>) {
  const read = createAnswerVaultTools({ store: vault })[0]!;
  const result = await read.execute("call", args as never);
  return (result.details as { entries: AnswerVaultEntryV1[] }).entries;
}

test("get_answer_vault without a domain returns only answers with no site scope", async () => {
  const vault = await seededVault();
  const entries = await readTool(vault, {});
  assert.deepEqual(entries.map((entry) => entry.value), ["Yes"]);
  assert.deepEqual(
    (await readTool(vault, { category: "salary_range" })).map((entry) => entry.value),
    [],
  );
});

test("get_answer_vault with a domain adds the answers scoped to that site", async () => {
  const vault = await seededVault();
  assert.deepEqual(
    (await readTool(vault, { domain: "careers.jobs.acme.com" })).map((entry) => entry.value).sort(),
    ["400k", "Yes"],
  );
  assert.deepEqual(
    (await readTool(vault, { domain: "jobs.other.com" })).map((entry) => entry.value),
    ["Yes"],
  );
});
