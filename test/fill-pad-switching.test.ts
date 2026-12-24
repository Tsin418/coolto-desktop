import assert from "node:assert/strict";
import test from "node:test";

import { PAD_JOB, padSetup } from "./support/fill-pad-setup.js";
import { deferred } from "./support/renderer-mount.js";

const A = PAD_JOB;
const B = { ...PAD_JOB, id: "jd-2", title: "产品经理", company: "云帆网络", sourceUrl: "https://jobs.other.test/2" };

test("a slow read of the job before never puts its letter behind the job that is shown now", async () => {
  const { service, letters, waits, written } = padSetup({ jobs: [A, B] });
  letters["jd-1"] = "写给星河的信";
  letters["jd-2"] = "写给云帆的信";
  const slow = deferred<void>();
  waits.set("jd-1", slow.promise);
  service.setJob({ jdId: "jd-1", way: "web" });
  const before = service.view();
  service.setJob({ jdId: "jd-2", way: "web" });
  const now = await service.view();
  slow.resolve();
  await before;
  const letter = now.job!.items.find(({ label }) => label === "求职信")!;
  assert.equal(letter.value, "写给云帆的信");
  await service.copy(letter.id, "dash");
  assert.deepEqual(written, ["写给云帆的信"]);
});

test("a click on the job that was just left copies nothing of the next one, neither text nor file", async () => {
  const { service, copies, written } = padSetup({ jobs: [A, B], resumes: ["简历"] });
  service.setJob({ jdId: "jd-1", way: "web" });
  const shown = await service.view();
  service.setJob({ jdId: "jd-2", way: "web" });
  await service.view();
  for (const { id } of shown.job!.items) await assert.rejects(service.copy(id, "dash"), /已经改过/u);
  await assert.rejects(service.copyResume("jd-1"), /岗位已经换了/u);
  assert.deepEqual([written, copies], [[], []]);
  await service.copyResume("jd-2");
  assert.deepEqual(copies, [["jd-2", { kind: "file", id: "简历" }, "林溪-jd-2"]]);
});

test("answers written for one company's site leave with its job", async () => {
  const { service } = padSetup({ jobs: [A, B] });
  service.setJob({ jdId: "jd-2", way: "web" });
  assert.ok((await service.view()).answers.some(({ id }) => id === "answer:a3"));
  service.setJob({ jdId: "jd-1", way: "web" });
  const view = await service.view();
  assert.ok(!JSON.stringify(view).includes("别家"));
  await assert.rejects(service.copy("answer:a3", "dash"));
});

test("a click that brings the window forward copies the text as it is now, not as it was shown", async () => {
  const { service, letters, waits, written } = padSetup();
  service.setJob({ jdId: "jd-1", way: "web" });
  await service.view();
  letters["jd-1"] = "刚改过的信";
  // Coming to the front reads again; the click follows at once.
  const reading = service.view();
  await service.copy("job:jd-1:message", "dash");
  await reading;
  assert.deepEqual(written, ["刚改过的信"]);
  // Changed once more while the click waited for the read before.
  const slow = deferred<void>();
  waits.set("jd-1", slow.promise);
  void service.view();
  const copying = service.copy("job:jd-1:message", "dash");
  letters["jd-1"] = "最后一版";
  const newest = service.view();
  slow.resolve();
  await Promise.all([copying, newest]);
  assert.equal(written.at(-1), "最后一版");
});

test("what a job's text still lacks is said here too", async () => {
  const { service, letters } = padSetup();
  letters["jd-1"] = "您好，我最快[到岗时间]到岗。";
  service.setJob({ jdId: "jd-1", way: "web" });
  assert.deepEqual((await service.view()).job?.unfilled, ["[到岗时间]"]);
});

test("a read that ends after the window was closed leaves nothing behind", async () => {
  const { service, waits, written } = padSetup();
  const slow = deferred<void>();
  waits.set("jd-1", slow.promise);
  service.setJob({ jdId: "jd-1", way: "web" });
  const reading = service.view();
  service.clear();
  slow.resolve();
  await reading;
  await assert.rejects(service.copy("profile:name", "dash"));
  await assert.rejects(service.copyResume("jd-1"));
  assert.deepEqual(written, []);
  assert.equal((await service.view()).job, undefined);
});

test("a job deleted meanwhile is not recorded, and one that was slow to save is not saved twice", async () => {
  const { service, created, jobs, sources } = padSetup({ jobs: [A, B] });
  service.setJob({ jdId: "jd-1", way: "web" });
  await service.view();
  jobs.shift();
  await assert.rejects(service.record({ jdId: "jd-1", again: false }), /已经不在了/u);
  assert.equal(created.length, 0);

  service.setJob({ jdId: "jd-2", way: "web" });
  const slow = deferred<void>();
  const { execute } = sources.records;
  sources.records.execute = async (id) => { await slow.promise; return execute(id); };
  const { now } = Date;
  const first = service.record({ jdId: "jd-2", again: false });
  try {
    Date.now = () => now() + 5_000;
    const second = service.record({ jdId: "jd-2", again: false });
    slow.resolve();
    await Promise.all([first, second]);
  } finally { Date.now = now; }
  assert.equal(created.length, 1);
});

test("an undo goes back to the job with the way and the resume it was recorded with", async () => {
  const { service, created } = padSetup({ jobs: [A, B], resumes: ["主简历", "另一份"] });
  service.setJob({ jdId: "jd-1", way: "referral", resume: { kind: "file", id: "另一份" } });
  await service.record({ jdId: "jd-1", again: false });
  service.setJob({ jdId: "jd-2", way: "web" });
  await service.undo();
  const { job } = await service.view();
  assert.deepEqual([job?.jdId, job?.way, job?.resumeTitle], ["jd-1", "referral", "另一份"]);
  await service.record({ jdId: "jd-1", again: false });
  assert.deepEqual(created.map(({ resumeFileId, deliveryMethod }) => [resumeFileId, deliveryMethod]),
    [["另一份", "referral"], ["另一份", "referral"]]);
});
