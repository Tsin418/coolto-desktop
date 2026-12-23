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
      instruction: string; waitingForEarlierCard?: boolean;
    };
  return { approvals, prepare, saved, store };
}

// Only one job can be on the card; a second one silently discarded the first while both tool
// results told the Agent (and so the user) that a card was waiting. Now it waits its turn.
test("a second job leaves the first card alone and says that it waits", async () => {
  const { approvals, prepare, store } = setup();
  assert.equal((await prepare(jobA)).waitingForEarlierCard, undefined);
  const card = approvals.listPending();
  const second = await prepare(jobB);
  assert.deepEqual(approvals.listPending(), card);
  assert.equal(second.waitingForEarlierCard, true);
  assert.match(second.instruction, /排队，尚未保存.*「前端工程师」/u);
  assert.deepEqual(store.getWaiting().map(({ title }) => title), ["后端工程师"]);
});

test("correcting the same job is not reported as losing one", async () => {
  const { prepare, store } = setup();
  await prepare(jobA);
  for (const corrected of [
    { ...jobA, title: "高级前端工程师" },
    { ...jobA, title: "高级前端工程师", rawText: `${jobA.rawText}\n工作地点：北京。` },
  ]) {
    const result = await prepare(corrected);
    assert.equal(result.waitingForEarlierCard, undefined);
    assert.doesNotMatch(result.instruction, /尚未保存/u);
    assert.deepEqual(store.getWaiting(), []);
  }
});

test("a job that was already decided is not reported as lost", async () => {
  const { approvals, prepare, saved } = setup();
  await prepare(jobA);
  await approvals.resolve(approvals.listPending()[0]!.id, { type: "accept" });
  assert.deepEqual(saved, ["前端工程师"]);
  assert.equal((await prepare(jobB)).waitingForEarlierCard, undefined);
});

// The host shows the jobs that wait; the Agent only prepares the ones it has not prepared yet.
test("after a job is saved the Agent knows which ones wait and which are still to prepare", () => {
  const prompt = buildJdContinuationPrompt({ jdId: "jd-1", title: "后端工程师" }, ["前端工程师"]);
  assert.match(prompt, /「前端工程师」.*不要为它们再次调用 prepare_jd_import/u);
  assert.match(prompt, /从未准备过的，请接着逐个调用 prepare_jd_import/u);
  assert.doesNotMatch(buildJdContinuationPrompt({ jdId: "jd-1", title: "后端工程师" }), /等用户确认/u);
});

// "产品经理" twice, no company given and one requirement every job has: the second took the place of the first.
test("two jobs that share a title and a common requirement are both kept", async () => {
  const { prepare, store } = setup();
  const asks = (...texts: string[]) => texts.map((text) => ({ text, category: "skill", importance: "high" as const, keywords: [] }));
  const job = (rawText: string, requirements: ReturnType<typeof asks>) =>
    ({ rawText, title: "产品经理", requirements }) as unknown as typeof jobA;
  await prepare(job("增长方向：本科及以上学历，做过用户增长，会 SQL", asks("本科及以上学历", "做过用户增长", "会 SQL")));
  const second = await prepare(job("支付方向：本科及以上学历，懂清结算，有银行经验", asks("本科及以上学历", "懂清结算", "有银行经验")));
  assert.equal(second.waitingForEarlierCard, true);
  assert.equal(store.getActive()?.rawText.startsWith("增长方向"), true);
  await prepare(job("招产品经理，急", asks()));
  assert.equal(store.getWaiting().length, 2);
});
