/** The fill window records and takes back while the main window, mail and the chat work on the same record. */
import assert from "node:assert/strict";
import test from "node:test";

import { PAD_JOB, padSetup } from "./support/fill-pad-setup.js";
import { noticeDialog } from "./support/notice-tracker.js";

const { ApplicationProposalService } = await import("../src/desktop/main/application-library/application-proposal-service.js");
const { ApplicationTrackerDetailService } = await import("../src/desktop/main/tracker/application-tracker-detail-service.js");
const { StatusEventReader } = await import("../src/desktop/main/tracker/status-event-reader.js");

/** The fill window with an application just recorded from it, over the real local store. */
async function recorded() {
  const tracker = await noticeDialog();
  const { applications, interviews, notes, reminders, store } = tracker;
  const job = await tracker.jobs.createJd({ title: PAD_JOB.title, company: PAD_JOB.company, rawText: "岗位描述" });
  const proposals = new ApplicationProposalService(store, applications);
  const detail = new ApplicationTrackerDetailService(new StatusEventReader(store), interviews, notes, reminders, store);
  const pad = padSetup({ jobs: [{ ...PAD_JOB, id: job.id }] });
  pad.sources.records = {
    prepareCreate: (input) => proposals.prepareCreate(input),
    prepareDelete: (id) => proposals.prepareDelete(id),
    execute: (id) => proposals.execute(id) as Promise<{ id: string }>,
    get: (id) => applications.getApplication(id),
    detail: (id) => detail.get(id),
  };
  const { snapshot } = pad.sources;
  pad.sources.snapshot = async () => ({
    ...await snapshot(), applications: (await applications.listApplications({ limit: 10 })).items,
  });
  pad.service.setJob({ jdId: job.id, way: "web" });
  await pad.service.view();
  assert.deepEqual(await pad.service.record({ jdId: job.id, again: false }), { status: "recorded" });
  const { applicationId } = (await pad.service.view()).recorded!;
  return { ...tracker, pad: pad.service, told: pad.told, applicationId, proposals };
}
const CHANGED = /之后改过了/u;

test("an undo in the fill window never takes an interview, a note or a reminder along that was added since", async () => {
  const added = {
    interview: (id: string, t: Awaited<ReturnType<typeof recorded>>) => t.interview(id, "2026-12-28T06:00:00Z"),
    note: (id: string, t: Awaited<ReturnType<typeof recorded>>) =>
      t.notes.create(id, { interviewRoundId: null, noteType: "general", content: "电话聊过，薪资 25k" }),
    reminder: (id: string, t: Awaited<ReturnType<typeof recorded>>) =>
      t.reminders.create(id, { interviewRoundId: null, title: "回访", remindAt: "2026-12-29T02:00:00Z", status: "scheduled" }),
  };
  for (const [name, add] of Object.entries(added)) {
    const world = await recorded();
    await add(world.applicationId, world);
    await assert.rejects(world.pad.undo(), CHANGED, name);
    assert.equal((await world.applications.getApplication(world.applicationId)).status, "applied", name);
    const left = [...await world.interviews.list(), ...await world.notes.list(), ...await world.reminders.list()];
    assert.equal(left.length, 1, name);
    assert.equal((await world.pad.view()).recorded?.undone, false, name);
  }
});

test("a card dragged on the board, or a pasted notice, keeps the record from being taken back in the fill window", async () => {
  const dragged = await recorded();
  await dragged.applications.transitionApplication(dragged.applicationId, { toStatus: "screening" });
  await assert.rejects(dragged.pad.undo(), CHANGED);
  assert.equal((await dragged.applications.getApplication(dragged.applicationId)).status, "screening");

  const noticed = await recorded();
  const view = await noticed.notices.check({ text: "【星河科技】林溪您好，邀请您参加后端实习生岗位的面试，时间：12月28日 14:00，线上视频。" });
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  await noticed.notices.save(view.update.id);
  await assert.rejects(noticed.pad.undo(), CHANGED);
  assert.equal((await noticed.interviews.list()).length, 1);
});

test("untouched, it goes, and the card that is dropped on another column at that moment changes nothing", async () => {
  const { applicationId, applications, proposals, pad, told } = await recorded();
  const drop = await proposals.prepareTransition(applicationId, { toStatus: "screening" });
  await pad.undo();
  assert.equal(told.at(-1)?.undone, true);
  await assert.rejects(proposals.execute(drop.id));
  assert.equal((await applications.listApplications({ limit: 10 })).items.length, 0);
});

test("a record deleted on the applications page meanwhile is simply gone, not an error to repeat", async () => {
  const { applicationId, proposals, pad, told } = await recorded();
  await proposals.execute((await proposals.prepareDelete(applicationId)).id);
  await pad.undo();
  assert.equal((await pad.view()).recorded?.undone, true);
  assert.equal(told.at(-1)?.undone, true);
});
