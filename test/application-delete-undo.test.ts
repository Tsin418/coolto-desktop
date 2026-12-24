import assert from "node:assert/strict";
import test from "node:test";

import { openStore, noop } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import("../src/desktop/main/application-library/application-sync-store.js");
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { NoteSyncStore } = await import("../src/desktop/main/tracker/note-sync-store.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");
const { newApplicationJob } = await import("../src/desktop/main/application-library/application-new-job.js");
const { liveEntities } = await import("../src/desktop/main/sync/readable-records.js");

const input = { companyName: "星河科技", roleName: "前端工程师", deliveryMethod: "manual" as const };

async function world() {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const jobs = () => liveEntities(store, "job_description").map((item) => item.entityId);
  /** Recorded with company and role only, so the job is made with it. */
  const record = () => {
    const job = newApplicationJob(input);
    return applications.createApplication({ ...input, jdId: job.id }, undefined, job);
  };
  return { store, applications, jobs, record };
}

test("a delete takes the bare job along and can be taken back with everything", async () => {
  const { store, applications, jobs, record } = await world();
  const application = await record();
  const interviews = new InterviewSyncStore(store, noop);
  const notes = new NoteSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  await interviews.create(application.id, {
    roundNumber: 1, interviewType: "video", scheduledAt: "2026-12-30T02:00:00.000Z",
    timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled",
  });
  await notes.create(application.id, { noteType: "general", content: "记一下" });
  await reminders.create(application.id, { title: "跟进", remindAt: "2099-01-01T01:00:00.000Z", status: "scheduled" });

  const job = applications.jobGoingWith(application.id)!;
  assert.equal(job.title, "前端工程师");
  await applications.deleteApplication(application.id, undefined, job.id);
  assert.deepEqual(jobs(), []);
  assert.equal((await reminders.list()).length, 0);

  const restored = await applications.restoreApplication(application.id);
  assert.equal(restored.companyName, "星河科技");
  assert.equal(restored.jdId, job.id);
  assert.deepEqual(jobs(), [job.id]);
  assert.equal((await interviews.list(application.id)).length, 1);
  assert.equal((await notes.list(application.id)).length, 1);
  assert.equal((await reminders.list(application.id)).length, 1);
  await assert.rejects(applications.restoreApplication(application.id), /不能撤销/u);
});

test("a job with another application, or saved on its own, stays", async () => {
  const { applications, jobs, record } = await world();
  const first = await record();
  const second = await applications.createApplication({ ...input, jdId: first.jdId });
  assert.equal(applications.jobGoingWith(first.id), undefined);
  await applications.deleteApplication(second.id);
  // Recorded later for a job that was already there: not made together.
  await new Promise((done) => setTimeout(done, 5));
  const later = await applications.createApplication({ ...input, jdId: first.jdId });
  await applications.deleteApplication(first.id);
  assert.equal(applications.jobGoingWith(later.id), undefined);
  assert.equal(jobs().length, 1);
});
