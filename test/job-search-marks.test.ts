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
