/** One job comes in by several ways at once: a batch from a search, a pasted page, a table, a notice. */
import assert from "node:assert/strict";
import test from "node:test";

import type { FoundJob } from "../src/job-search/types.js";
import { appliedWithoutText } from "../src/desktop/renderer/src/job-assets/job-repository-filter.js";
import { noticeDialog } from "./support/notice-tracker.js";

const { JdProposalService } = await import("../src/desktop/main/jd-library/jd-proposal-service.js");
const { saveFoundJobs } = await import("../src/desktop/main/job-search/saved-jobs.js");
const { ApplicationProposalService } = await import("../src/desktop/main/application-library/application-proposal-service.js");

const TEXT = "岗位职责：\n1. 负责推荐系统的开发\n任职要求：\n1. 熟悉 Java\n2. 本科及以上学历";
const found = (n: number, title: string): FoundJob => ({
  id: `s:${n}`, title, company: "星河科技", location: "上海", url: `https://jobs.xinghe.example/${n}`, text: `${title}\n${TEXT}`,
} as unknown as FoundJob);

async function world() {
  const tracker = await noticeDialog();
  const proposals = new JdProposalService(tracker.store, tracker.jobs);
  const library = { proposals, listJds: (input: never) => tracker.jobs.listJds(input) } as never;
  const all = async () => (await tracker.jobs.listJds({ limit: 100, includeArchived: true })).items;
  const save = (jobs: FoundJob[]) => saveFoundJobs(jobs, library, async (job) => job, String);
  return { ...tracker, proposals, all, save };
}

test("a batch that broke off when the app was closed goes on after one of its jobs was pasted, and doubles none", async () => {
  const { all, proposals, save } = await world();
  const batch = [found(1, "后端开发工程师"), found(2, "产品经理"), found(3, "数据分析师")];
  assert.equal((await save(batch.slice(0, 1))).saved.length, 1);

  // Pasted from its page: the address is known, the words are those of the page.
  const pasted = await proposals.prepareCreate({
    title: "产品经理", company: "星河科技", location: "上海", sourceUrl: "https://jobs.xinghe.example/2?from=share", rawText: `产品经理\n星河科技\n${TEXT}`, required: [], preferred: [],
  });
  assert.equal(pasted.duplicate, null);
  await proposals.execute(pasted.id);
  // The one that was saved before the app closed is known when it is pasted now.
  const again = await proposals.prepareCreate({
    title: "后端开发工程师", company: "星河科技", location: "上海", sourceUrl: "https://jobs.xinghe.example/1", rawText: TEXT, required: [], preferred: [],
  });
  assert.ok(again.duplicate);

  const rest = await save(batch);
  assert.deepEqual([rest.saved.length, rest.existing.length, rest.failed.length], [1, 2, 0]);
  assert.deepEqual((await all()).map(({ title }) => title).sort(), ["产品经理", "后端开发工程师", "数据分析师"].sort());
});

test("a job recorded without its description gets its interview from a notice and its text from a search, as one job", async () => {
  const { all, applications, interviews, notices, save, store } = await world();
  const records = new ApplicationProposalService(store, applications);
  const recorded = await records.prepareCreate({ companyName: "星河科技", roleName: "后端开发工程师", deliveryMethod: "manual", appliedAt: "2026-12-10T02:00:00Z" });
  await records.execute(recorded.id);
  const [bare] = await all();
  assert.equal(appliedWithoutText({ ...bare, archived: false, applications: [{}] } as never), true);

  const view = await notices.check({ text: "【星河科技】张同学您好，邀请您参加后端开发工程师岗位的面试，时间：12月28日 14:00，线上视频。" });
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  await notices.save(view.update.id);
  const { items } = await applications.listApplications({ limit: 10 });
  assert.deepEqual(items.map(({ status, jdId }) => [status, jdId]), [["interviewing", bare!.id]]);
  assert.equal((await interviews.list()).length, 1);

  assert.deepEqual((await save([found(1, "后端开发工程师")])).saved.map(({ jdId }) => jdId), [bare!.id]);
  const jobs = await all();
  assert.equal(jobs.length, 1);
  assert.match(jobs[0]!.rawText, /推荐系统/u);
  assert.equal(appliedWithoutText({ ...jobs[0], archived: false, applications: [{}] } as never), false);
});
