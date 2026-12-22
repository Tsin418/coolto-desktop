import assert from "node:assert/strict";
import test from "node:test";

import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import type { AnswerVaultWriteInputV1 } from "../src/agent-task/answer-vault-types.js";

const store = new AnswerVaultStore(
  "owner-1",
  new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()),
);
const save = (questionKey: string, value: string) => store.validate({
  category: "salary_range", questionKey, value, scopeDomains: [],
} as AnswerVaultWriteInputV1);

test("a birthday, ID number or past salary is refused in every common wording", async () => {
  for (const questionKey of [
    "Birthday", "Birth date", "出生年月", "生日", "National ID", "ID number", "Nationality",
    "Current salary", "Previous annual compensation", "Salary history", "目前薪资", "上一份工作年薪",
  ]) await assert.rejects(save(questionKey, "x"), /禁存范围/u, questionKey);
});

test("what the user wants to earn and other job facts stay storable", async () => {
  for (const [questionKey, value] of [
    ["Expected salary", "40k"], ["期望薪资", "40k"], ["目前期望薪资", "40k"],
    ["What are your current salary expectations?", "40k"], ["Current company", "Acme"],
    ["Job ID number", "R-2041"], ["如何实现收入增长", "拓展渠道"],
  ]) await save(questionKey!, value!);
});
