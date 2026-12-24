import assert from "node:assert/strict";
import test from "node:test";

import { setup } from "./support/job-search-setup.js";
import { fixture } from "./support/job-source-fixtures.js";

const REPLIES = [
  ["/Query?", fixture("tencent-list.json")], ["/ByPostId?", fixture("tencent-detail.json")],
  ["/front/list", fixture("didi-list.json")], ["/social-list", 503], ["/api/v1/jobs", fixture("workable-search.json")],
] as const;
const QUERY = { keyword: "产品经理", city: "", kind: "social" } as const;

test("a job that was opened is marked as seen, also after a restart", async () => {
  const { service, make } = setup(REPLIES);
  const { jobs } = await service.search(QUERY, false, () => undefined);
  const [first] = jobs.filter(({ sourceId }) => sourceId === "tencent");
  assert.equal(first!.viewed, false);
  assert.equal((await service.detail(first!.id)).job.viewed, true);
  const again = await make().search(QUERY, false, () => undefined);
  assert.deepEqual(again.jobs.filter(({ viewed }) => viewed).map(({ id }) => id), [first!.id]);
});

test("a job with a recorded application is marked, and one that may not have been sent is not", async () => {
  const { service, applications } = setup(REPLIES);
  const { jobs } = await service.search(QUERY, false, () => undefined);
  const [one, two] = jobs.filter(({ sourceId }) => sourceId === "tencent");
  const { saved } = await service.save([one!.id, two!.id]);
  applications.push({ jdId: saved[0]!.jdId, pendingConfirmation: false }, { jdId: saved[1]!.jdId, pendingConfirmation: true });
  const after = (await service.last())!.jobs;
  assert.deepEqual(after.filter(({ applied }) => applied).map(({ id }) => id), [one!.id]);
});

test("a search says how many fitting jobs are in other places", async () => {
  const { service } = setup(REPLIES);
  const everywhere = await service.search(QUERY, false, () => undefined);
  const nowhere = await service.search({ ...QUERY, city: "哈尔滨" }, false, () => undefined);
  assert.equal(everywhere.elsewhere, 0);
  assert.ok(nowhere.elsewhere > 0, String(nowhere.elsewhere));
});

test("a job saved or applied to long ago is still recognised after hundreds of newer ones", async () => {
  const { service, jobs, applications } = setup(REPLIES);
  const [first, second] = (await service.search(QUERY, false, () => undefined)).jobs.filter(({ sourceId }) => sourceId === "tencent");
  const form = { company: null, location: null, required: [], preferred: [] };
  // As a table of applications leaves them: newest first, the old ones behind the first page of 500.
  const newer = Array.from({ length: 600 }, (_, index) => ({ ...form, id: `new-${index}`, title: "x", rawText: "text", sourceUrl: `https://example.com/${index}` }));
  jobs.items.push(...newer, { ...form, id: "old", title: first!.title, rawText: "text", sourceUrl: first!.url },
    { ...form, id: "bare", title: second!.title, rawText: "", sourceUrl: second!.url });
  jobs.library.listJds = async (options: { limit: number; cursor?: string }) => {
    const start = Number(options.cursor ?? 0);
    const next = start + options.limit;
    return { items: jobs.items.slice(start, next) as never, nextCursor: next < jobs.items.length ? String(next) : null };
  };
  applications.push({ jdId: "bare", pendingConfirmation: false });
  const shown = (await service.last())!.jobs;
  const found = (id: string) => shown.find((job) => job.id === id)!;
  assert.equal(found(first!.id).jdId, "old");
  // Recorded without a description: not "saved", so that saving can fill it, but applied all the same.
  assert.deepEqual([found(second!.id).jdId, found(second!.id).applied], [null, true]);
});
