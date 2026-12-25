/** Taking an import back in a later run of the app: what was there before is there again, and nothing of the user is lost. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { readTable } from "../src/tracker/sheet/columns.js";
import { parseDelimited } from "../src/tracker/sheet/delimited.js";
import { importRecords, undoImport, type SheetImportPorts } from "../src/tracker/sheet/import-run.js";
import { planRows } from "../src/tracker/sheet/plan.js";
import type { SheetImportBatch } from "../src/desktop/shared/types.js";
import { API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, restoreFrom } from "./support/data-restore-workspace.js";

const load = (path: string) => import(`../src/desktop/main/${path}.js`);
const { ApplicationProposalService } = await load("application-library/application-proposal-service");
const { ApplicationTrackerDetailService } = await load("tracker/application-tracker-detail-service");
const { StatusEventReader } = await load("tracker/status-event-reader");
const { InterviewProposalService } = await load("tracker/interview-proposal-service");
const { ReminderProposalService } = await load("tracker/reminder-proposal-service");
const { NoticeCheckService } = await load("mail-connections/notice-check-service");
const { noticeApplicationWriter } = await load("mail-connections/notice-application-writer");
const { electronSheetImportBatches } = await load("application-library/electron-sheet-import-batches");

const folder = await mkdtemp(join(tmpdir(), "coolto-sheet-undo-"));
after(async () => { await closeWorkspaces(); await rm(folder, { recursive: true, force: true, maxRetries: 5 }); });

const NOW = new Date(2026, 11, 25, 12);
/** The last row is the job that `fillWorkspace` has saved with a description and applied to already. */
const TABLE = "甲\t后端\t2026-12-01\t一面\t2027-01-05 14:00\t很好\n甲\t后端\t2026-12-09\n乙\t测试\t2026-12-02\t挂了\n云帆\t产品经理\t2026-12-03";
const rowsOf = (text: string) => {
  const table = readTable(parseDelimited(`公司\t岗位\t投递日期\t状态\t面试时间\t备注\n${text}`), NOW);
  return planRows(table.rows, table.columns, [], NOW).filter((row) => row.savable).map((row) => row.record);
};

/** One run of the app for one user; `restart` is the next one, on the same files. */
async function start(ownerId?: string) {
  const space = await openWorkspace(ownerId);
  const { applications, applyDrafts, interviews, notes, reminders, syncStore } = space;
  const proposals = new ApplicationProposalService(syncStore, applications, (jdId: string) => applyDrafts.hasText(jdId));
  const detail = new ApplicationTrackerDetailService(new StatusEventReader(syncStore), interviews, notes, reminders, syncStore);
  const ports: SheetImportPorts = {
    applications: {
      get: (id) => applications.getApplication(id), list: (options) => applications.listApplications(options), prepareCreate: (input) => proposals.prepareCreate(input),
      prepareDelete: (id, brought) => proposals.prepareDelete(id, brought), executeProposal: (id) => proposals.execute(id),
    },
    detail: (id) => detail.get(id),
  };
  const batches = electronSheetImportBatches(API, space.ownerId, () => true);
  const all = async (): Promise<Array<Record<string, any>>> => (await applications.listApplications({ limit: 500 })).items;
  return {
    ...space, ports, batches, all,
    named: async (company: string) => (await all()).find((item) => item.companyName === company)!,
    /** As the import window does it. */
    async import(text: string): Promise<string> {
      const batchId = randomUUID();
      const written: Promise<void>[] = [];
      const brought = (await batches.list() as SheetImportBatch[]).flatMap(({ items }) => items.flatMap(({ job }) => job ?? []));
      const outcome = await importRecords(rowsOf(text), ports, {
        brought, onCreated: (item) => { written.push(batches.record(batchId, item)); },
      }, undefined, NOW.getTime());
      assert.deepEqual(outcome.failed, []);
      await Promise.all(written);
      return batchId;
    },
    /** Takes back what the list on the disk still names; `most` records, as after a kill. */
    async undo(batchId: string, most = Infinity) {
      const items = (await batches.list() as SheetImportBatch[]).find(({ id }) => id === batchId)?.items ?? [];
      const written: Promise<void>[] = [];
      let done = 0;
      const { removed, gone, kept, failed, jobsKept } = await undoImport(items, ports, {
        stopped: () => done >= most, onProgress: (count) => { done = count; },
        onSettled: ({ id }) => { written.push(batches.forget(batchId, [id])); },
      });
      await Promise.all(written);
      return { removed, gone, kept: kept.map(({ label }) => label), failed: failed.map(({ label }) => label),
        ...jobsKept ? { jobsKept } : {} };
    },
    restart: () => { syncStore.close(); return start(space.ownerId); },
  };
}
type Run = Awaited<ReturnType<typeof start>>;

const TYPES = ["experience", "job_description", "resume", "application", "application_status_event",
  "interview_round", "application_note", "reminder", "user_preference", "user_profile"];
/** Every record that is not deleted, with every field as it is stored. */
const everything = async (run: Run) => ({
  records: Object.fromEntries(TYPES.map((type) => [type, (run.syncStore.listEntities(type) as Array<Record<string, any>>)
    .filter(({ operation }) => operation !== "delete").map(({ entityId, payload }) => [entityId, payload] as const)
    .sort(([left], [right]) => left.localeCompare(right))])),
  texts: await run.applyDrafts.all(),
});
/** Without the records of one application, and without its job. */
const without = ({ records, texts }: Awaited<ReturnType<typeof everything>>, { id, jdId }: Record<string, any>) => ({
  records: Object.fromEntries(Object.entries(records).map(([type, list]) =>
    [type, list.filter(([entityId, payload]) => entityId !== id && entityId !== jdId && payload.applicationId !== id)])), texts,
});

test("undone after a restart, everything is field by field as it was before the import", async () => {
  const first = await start();
  await fillWorkspace(first);
  const before = await everything(first);
  const batch = await first.import(TABLE);
  assert.equal((await first.all()).length, 6);
  const second = await first.restart();
  assert.deepEqual(await second.undo(batch), { removed: 4, gone: 0, kept: [], failed: [] });
  assert.deepEqual(await everything(second), before);
  assert.deepEqual(await second.batches.list(), []);
});

test("however far an undo had come when the app was killed, the next run takes back the rest", async () => {
  for (let done = 0; done <= 4; done += 1) {
    const first = await start();
    await fillWorkspace(first);
    const before = await everything(first);
    const batch = await first.import(TABLE);
    await first.undo(batch, done);
    const second = await first.restart();
    assert.equal((await second.undo(batch)).removed, 4 - done);
    assert.deepEqual(await everything(second), before, `${done} undone before the kill`);
  }
});

type Change = (run: Run, record: Record<string, any>) => Promise<unknown>;
const CHANGES: Record<string, Change> = {
  "an interview": (run, { id }) => run.interviews.create(id, {
    roundNumber: 2, interviewType: "video", scheduledAt: "2027-02-05T02:00:00.000Z", timezone: "Asia/Shanghai", status: "scheduled" }),
  "a reminder": (run, { id }) => run.reminders.create(id, { title: "跟进", remindAt: "2027-02-05T02:00:00.000Z", status: "scheduled" }),
  "a note": (run, { id }) => run.notes.create(id, { noteType: "general", content: "约了电话" }),
  "another status": (run, { id }) => run.applications.transitionApplication(id, { toStatus: "screening" }),
  "another contact": (run, record) => run.applications.updateApplication(record.id, { ...record, contact: "王工" }),
  "a notice": async (run) => {
    const { applications, interviews, jds: jobs, reminders, syncStore } = run;
    const notices = new NoticeCheckService({
      applications, interviews, deviceZone: "Asia/Shanghai", now: () => NOW.getTime(),
      interviewProposals: new InterviewProposalService(interviews), reminderProposals: new ReminderProposalService(reminders),
      newApplications: noticeApplicationWriter({ jobs, applications }),
      statusEvents: (id: string) => new StatusEventReader(syncStore).list(id),
    });
    const view = await notices.check({ text: "【星河科技】张同学您好，邀请您参加后端开发工程师岗位的面试，时间：12月28日 14:00，线上视频。" });
    assert.ok(view.recognized && view.update, JSON.stringify(view));
    await notices.save(view.update.id);
  },
};
for (const [name, change] of Object.entries(CHANGES)) {
  test(`${name} that came to a record since the import keeps it with all that is on it`, async () => {
    const first = await start();
    const batch = await first.import("星河科技\t后端开发工程师\t2026-12-02\t\t\t内推\n丙\t运营\t2026-12-02");
    const second = await first.restart();
    await change(second, await second.named("星河科技"));
    const changed = without(await everything(second), await second.named("丙"));
    const third = await second.restart();
    assert.deepEqual(await third.undo(batch), { removed: 1, gone: 0, kept: ["星河科技 · 后端开发工程师"], failed: [] });
    assert.deepEqual(await everything(third), changed);
  });
}

test("a job stays when another application or a description was added to it, and with a message written for it", async () => {
  const USES: Record<string, Change> = {
    "another application": (run, { jdId, companyName, roleName }) =>
      run.applications.createApplication({ jdId, companyName, roleName, deliveryMethod: "manual" }),
    "a description": async (run, { jdId }) => run.jds.updateJd(jdId, {
      title: "测试", company: "乙", location: null, sourceUrl: null, rawText: "负责接口测试", required: ["熟悉接口测试"], preferred: [],
    }, randomUUID()),
    "a message": (run, { jdId }) => run.applyDrafts.change(jdId, (draft: { messages: Record<string, unknown> }) => {
      draft.messages.email = { subject: "应聘测试", body: "您好", by: "user", sources: [], doubts: [], updatedAt: NOW.toISOString() };
    }),
  };
  for (const [name, use] of Object.entries(USES)) {
    const first = await start();
    const batch = await first.import("乙\t测试\t2026-12-02");
    const record = await first.named("乙");
    await use(first, record);
    const used = without(await everything(first), { id: record.id });
    const second = await first.restart();
    const outcome = await second.undo(batch);
    assert.equal(outcome.removed, 1);
    // Said on the bar, or the user wonders why the job is still there.
    assert.equal(outcome.jobsKept, name === "a message" ? 1 : undefined, name);
    assert.deepEqual(await everything(second), used, name);
    assert.deepEqual([...second.jds.savedJobIds()], [record.jdId], name);
  }
});

test("two imports with the same job leave nothing behind, whichever is taken back first", async () => {
  for (const order of [[1, 0], [0, 1]]) {
    const first = await start();
    await fillWorkspace(first);
    const before = await everything(first);
    const batches = [await first.import("甲\t后端\t2026-12-01")];
    const second = await first.restart();
    batches.push(await second.import("甲\t后端\t2026-12-09"));
    for (const at of order) assert.equal((await second.undo(batches[at]!)).removed, 1);
    assert.deepEqual(await everything(second), before, `order ${order.join()}`);
  }
});

test("a bare job that was there before the import is not taken for one it brought in", async () => {
  const run = await start();
  // What a pasted notice leaves when its application is deleted.
  const { id } = await run.jds.createJd({ title: "后端", company: "甲", rawText: "", sourceKind: "manual" });
  const before = await everything(run);
  await run.undo(await run.import("甲\t后端\t2026-12-01\n甲\t后端\t2026-12-09"));
  assert.deepEqual(await everything(run), before);
  assert.deepEqual([...run.jds.savedJobIds()], [id]);
});

test("a backup restored in between changes nothing about what the undo takes back", async () => {
  const first = await start();
  await fillWorkspace(first);
  const before = await everything(first);
  const batch = await first.import(TABLE);
  const file = join(folder, "backup.coolto-export.json");
  await exportWorkspace(first, file);
  await first.applications.deleteApplication((await first.named("乙")).id);
  await restoreFrom(first, file);
  const second = await first.restart();
  assert.deepEqual(await second.undo(batch), { removed: 4, gone: 0, kept: [], failed: [] });
  assert.deepEqual(await everything(second), before);
});

test("the imports of one user are not offered to another", async () => {
  const [one, other] = [await start(), await start()];
  await one.import("甲\t后端\t2026-12-01");
  assert.deepEqual(await other.batches.list(), []);
});

test("a record that cannot be read right now is not called deleted and can be tried again", async () => {
  const run = await start();
  const batch = await run.import("甲\t后端\t2026-12-01\n乙\t测试\t2026-12-02");
  await run.applications.deleteApplication((await run.named("乙")).id);
  const { get } = run.ports.applications;
  run.ports.applications.get = async (id) => { await get(id); throw new Error("database is locked"); };
  assert.deepEqual(await run.undo(batch), { removed: 0, gone: 1, kept: [], failed: ["甲 · 后端"] });
  run.ports.applications.get = get;
  assert.deepEqual(await run.undo(batch), { removed: 1, gone: 0, kept: [], failed: [] });
});

test("an interview the user has put into the calendar of the system keeps its record", async () => {
  const run = await start();
  const batch = await run.import("甲\t后端\t2026-12-01\n乙\t测试\t2026-12-02");
  const { id } = await run.named("甲");
  run.ports.inCalendar = async (applicationId) => applicationId === id;
  assert.deepEqual(await run.undo(batch), { removed: 1, gone: 0, kept: ["甲 · 后端"], failed: [] });
});
