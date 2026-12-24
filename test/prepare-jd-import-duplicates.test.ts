import assert from "node:assert/strict";
import test from "node:test";

import { validateToolArguments } from "@earendil-works/pi-ai";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { createPrepareJdImportTool } from "../src/tools/prepare-jd-import.js";
import { repositoryJd } from "./support/job-repository-fixture.js";

const saved = { ...repositoryJd("jd-1", "后端工程师"), company: "蓝鲸科技", rawText: "要求：熟悉 Go", sourceUrl: null };
const requirement = { text: "熟悉 Go", category: "skill", importance: "high" as const, keywords: ["Go"] };

function setup(known = saved) {
  const store = new JdProposalStore();
  const created: unknown[] = [];
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("not used"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    jdWriter: { createJd: async (input) => { created.push(input); return { ...saved, id: "jd-2", title: input.title }; } },
    jdProposalStore: store,
  });
  const jobs = { listJds: async () => ({ items: [known], nextCursor: null }) };
  const tool = createPrepareJdImportTool(store, approvals, jobs);
  const run = async (args: Record<string, unknown>) => {
    const params = validateToolArguments(tool, { type: "toolCall", id: "c", name: tool.name, arguments: args });
    const result = await tool.execute("c", params as never);
    return result.details as Record<string, any>;
  };
  return { approvals, created, run };
}

test("a job that is already saved is pointed out to the model and on the card", async () => {
  const { approvals, run } = setup();
  const result = await run({ rawText: "要求： 熟悉 Go", title: "Go 开发", requirements: [requirement] });
  assert.deepEqual(result.existingJob, { jdId: "jd-1", title: "后端工程师", company: "蓝鲸科技", reason: "same_text" });
  assert.match(result.instruction, /已保存过/u);
  const row = approvals.listPending()[0]!.preview!.summary!.find((item) => item.label === "已有正文相同的岗位");
  assert.equal(row?.value, "后端工程师 · 蓝鲸科技");
});

test("the description of a job that was only recorded belongs into that job", async () => {
  const { run } = setup({ ...saved, rawText: "", requirements: [] });
  const result = await run({ rawText: "要求：熟悉 Go", title: "后端工程师", company: "蓝鲸科技", requirements: [requirement] });
  assert.deepEqual([result.existingJob.reason, result.existingJob.withoutText], ["same_title_company", true]);
  assert.match(result.instruction, /还没有岗位描述.*编辑岗位.*投递记录/u);
  assert.doesNotMatch(result.instruction, /不需要就继续用已有的那份/u);
});

test("a new job is saved without a hint", async () => {
  const { approvals, run } = setup();
  const result = await run({ rawText: "招算法，熟悉 PyTorch", title: "算法", requirements: [requirement] });
  assert.equal("existingJob" in result, false);
  assert.equal(approvals.listPending()[0]!.preview!.summary!.some((item) => /已有/u.test(item.label)), false);
});

test("a short posting without requirements can be saved, and nothing has to be invented", async () => {
  const { approvals, created, run } = setup();
  const result = await run({ rawText: "招前端，15k", title: "前端", location: "上海", requirements: [] });
  assert.equal(result.requirementsCount, 0);
  assert.match(result.instruction, /没有写岗位要求/u);
  await approvals.resolve(approvals.listPending()[0]!.id, { type: "accept" } as never);
  assert.deepEqual([(created[0] as any).requirements, (created[0] as any).location], [[], "上海"]);
});
