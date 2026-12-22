import assert from "node:assert/strict";
import test from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { JdRecord } from "../src/api/types.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { buildJdContinuationPrompt } from "../src/desktop/main/jd-continuation.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { createPrepareJdImportTool } from "../src/tools/prepare-jd-import.js";

const jobA = {
  rawText: "字节跳动招聘前端工程师，要求 5 年 React 经验。", title: "前端工程师", company: "字节跳动",
  requirements: [{ text: "5 年 React 经验", category: "skill", importance: "high" as const, keywords: [] }],
};
const jobB = {
  rawText: "腾讯招聘后端工程师，要求 3 年 Go 经验。", title: "后端工程师", company: "腾讯",
  requirements: [{ text: "3 年 Go 经验", category: "skill", importance: "high" as const, keywords: [] }],
};

function setup() {
  const store = new JdProposalStore();
  const saved: string[] = [];
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("not used"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    jdWriter: { createJd: async (input) => {
      saved.push(input.title);
      return { id: "jd-1", title: input.title, requirements: [], jdHash: "h" } as unknown as JdRecord;
    } },
    jdProposalStore: store,
  });
  const tool = createPrepareJdImportTool(store, approvals);
  const prepare = async (params: typeof jobA) =>
    (await tool.execute("call", params)).details as {
      instruction: string; replacedUnsavedTitle?: string;
    };
  return { approvals, prepare, saved };
}

// Only one job can wait for confirmation; a second card silently discarded the first one while
// both tool results told the Agent (and so the user) that a card was waiting.
test("preparing a second job says that the first one was not saved", async () => {
  const { approvals, prepare } = setup();
  assert.equal((await prepare(jobA)).replacedUnsavedTitle, undefined);
  const second = await prepare(jobB);
  assert.equal(approvals.listPending().length, 1);
  assert.equal(second.replacedUnsavedTitle, "前端工程师");
  assert.match(second.instruction, /「前端工程师」.*尚未保存/u);
});

test("correcting the same job is not reported as losing one", async () => {
  const { prepare } = setup();
  await prepare(jobA);
  for (const corrected of [
    { ...jobA, title: "高级前端工程师" },
    { ...jobA, title: "高级前端工程师", rawText: `${jobA.rawText}\n工作地点：北京。` },
  ]) {
    const result = await prepare(corrected);
    assert.equal(result.replacedUnsavedTitle, undefined);
    assert.doesNotMatch(result.instruction, /尚未保存/u);
  }
});

test("a job that was already decided is not reported as lost", async () => {
  const { approvals, prepare, saved } = setup();
  await prepare(jobA);
  await approvals.resolve(approvals.listPending()[0]!.id, { type: "accept" });
  assert.deepEqual(saved, ["前端工程师"]);
  assert.equal((await prepare(jobB)).replacedUnsavedTitle, undefined);
});

// A user who pastes two jobs confirms the second one; the first must come back without asking.
test("after a job is saved the Agent is told to go on with the ones that had to wait", () => {
  const prompt = buildJdContinuationPrompt({ jdId: "jd-1", title: "后端工程师" });
  assert.match(prompt, /replacedUnsavedTitle/u);
  assert.match(prompt, /prepare_jd_import/u);
});
