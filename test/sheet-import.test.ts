import assert from "node:assert/strict";
import test from "node:test";

import { readTable } from "../src/tracker/sheet/columns.js";
import { parseDelimited } from "../src/tracker/sheet/delimited.js";
import { sheetExport } from "../src/tracker/sheet/export-rows.js";
import { applicationStats } from "../src/tracker/application-stats.js";
import { importRecords, undoImport, type SheetImportPorts } from "../src/tracker/sheet/import-run.js";
import { planRows } from "../src/tracker/sheet/plan.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import("../src/desktop/main/application-library/application-sync-store.js");
const { ApplicationProposalService } = await import("../src/desktop/main/application-library/application-proposal-service.js");
const validation = await import("../src/desktop/main/application-library/application-ipc-validation.js");
const childValidation = await import("../src/desktop/main/tracker/tracker-ipc-validation.js");
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { InterviewProposalService } = await import("../src/desktop/main/tracker/interview-proposal-service.js");
const { NoteSyncStore } = await import("../src/desktop/main/tracker/note-sync-store.js");
const { NoteProposalService } = await import("../src/desktop/main/tracker/note-proposal-service.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");
const { StatusEventReader } = await import("../src/desktop/main/tracker/status-event-reader.js");
const { ApplicationTrackerDetailService } = await import("../src/desktop/main/tracker/application-tracker-detail-service.js");
const { liveEntities } = await import("../src/desktop/main/sync/readable-records.js");

const NOW = new Date(2026, 11, 25, 12);

/** The services behind the window's calls, with its input checks. */
async function world() {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const proposals = new ApplicationProposalService(store, applications);
  const interviews = new InterviewSyncStore(store, noop);
  const interviewProposals = new InterviewProposalService(interviews);
  const notes = new NoteSyncStore(store, noop);
  const noteProposals = new NoteProposalService(notes);
  const details = new ApplicationTrackerDetailService(
    new StatusEventReader(store), interviews, notes, new ReminderSyncStore(store, noop), store);
  const ports: SheetImportPorts = {
    applications: {
      get: (id) => applications.getApplication(id),
      list: (options) => applications.listApplications(options),
      prepareCreate: (input) => proposals.prepareCreate(validation.parseApplicationCreate(input)),
      prepareDelete: (id) => proposals.prepareDelete(id),
      executeProposal: (id) => proposals.execute(id),
    },
    detail: (id) => details.get(id),
  };
  const all = async () => (await applications.listApplications({ limit: 500 })).items;
  const count = (type: "application" | "job_description" | "interview_round" | "application_note") =>
    liveEntities(store, type).length;
  return { store, applications, proposals, details, noteProposals, ports, all, count };
}

function plan(text: string, existing: Parameters<typeof planRows>[2] = []) {
  const table = readTable(parseDelimited(text), NOW);
  return planRows(table.rows, table.columns, existing, NOW);
}
const chosen = (rows: ReturnType<typeof plan>) => rows.filter((row) => row.chosen).map((row) => row.record);
const HEAD = "公司\t岗位\t投递日期\t状态\t渠道\t链接\t地点\t联系人\t内推码\t面试时间\t备注";

test("a chosen row becomes an application with its status, interview and note", async () => {
  const { ports, all, details, count } = await world();
  const rows = plan(`${HEAD}\n星河\t后端\t2026-12-01\t二面\t内推\thttps://a.example/1\t上海\t王工\t=X9\t2027-01-05 14:00\t"很好\n第二行"`);
  const outcome = await importRecords(chosen(rows), ports, {}, undefined, NOW.getTime());
  assert.deepEqual(outcome.failed, []);
  const [saved] = await all();
  assert.equal(saved!.status, "interviewing");
  assert.equal(saved!.deliveryMethod, "referral");
  assert.equal(saved!.referralCode, "=X9");
  assert.equal(saved!.contact, "王工");
  const detail = await details.get(saved!.id);
  assert.equal(detail.interviews[0]!.roundNumber, 2);
  assert.equal(detail.interviews[0]!.status, "scheduled");
  assert.equal(detail.notes[0]!.content, "地点：上海\n原状态：二面\n很好\n第二行");
  assert.equal(count("job_description"), 1);
});

test("500 rows are saved, can be stopped, and the whole batch can be taken back", async () => {
  const { ports, all, count } = await world();
  const statuses = ["已投", "筛选中", "一面", "挂了", "offer", "没消息"];
  const text = [HEAD, ...Array.from({ length: 500 }, (_, at) =>
    `公司${at}\t工程师\t2026-11-${String(at % 28 + 1).padStart(2, "0")}\t${statuses[at % 6]}\t官网\t\t\t\t\t\t${at % 5 ? "" : "备注"}`)].join("\n");
  const records = chosen(plan(text));
  assert.equal(records.length, 500);

  let done = 0;
  const stopped = await importRecords(records, ports, { onProgress: (n) => { done = n; }, stopped: () => done >= 3 });
  assert.equal(stopped.created.length, 3);
  await undoImport(stopped.created, ports, {});
  assert.equal(count("application") + count("job_description"), 0);

  const started = performance.now();
  const outcome = await importRecords(records, ports, {});
  const imported = performance.now() - started;
  assert.equal(outcome.created.length, 500);
  assert.deepEqual(outcome.failed, []);
  assert.equal((await all()).length, 500);

  const undone = await undoImport(outcome.created, ports, {});
  console.log(`500 rows: saved in ${Math.round(imported)} ms, taken back in ${Math.round(performance.now() - started - imported)} ms`);
  assert.equal(undone.removed, 500);
  for (const type of ["application", "job_description", "interview_round", "application_note"] as const) assert.equal(count(type), 0, type);
});

test("undo leaves a record that was changed afterwards, and takes the shared job with the rest", async () => {
  const { ports, noteProposals, all, count } = await world();
  const rows = plan(`${HEAD}\n甲\t后端\t2026-12-01\n甲\t后端\t2026-12-09\n乙\t测试\t2026-12-02`);
  const outcome = await importRecords(chosen(rows), ports, {});
  assert.equal(outcome.created.length, 3);
  assert.equal(count("job_description"), 2);
  const other = (await all()).find((item) => item.companyName === "乙")!;
  await noteProposals.execute((await noteProposals.prepareCreate(other.id, { noteType: "general", content: "约了电话" })).id);
  const undone = await undoImport(outcome.created, ports, {});
  assert.equal(undone.removed, 2);
  assert.deepEqual(undone.kept.map((item) => item.label), ["乙 · 测试"]);
  assert.equal(count("application"), 1);
  assert.equal(count("job_description"), 1);
});

test("a batch is still taken back whole, and a moved interview with its reminder keeps its application", async () => {
  const { store, ports, details, count } = await world();
  const reminders = new ReminderSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const rows = plan(`${HEAD}\n甲\t后端\t2026-12-01\t一面\t\t\t\t\t\t2027-01-05 14:00\n乙\t测试\t2026-12-02\t一面\t\t\t\t\t\t2027-01-06 14:00`);
  const outcome = await importRecords(chosen(rows), ports, {}, undefined, NOW.getTime());
  const moved = outcome.created.find((item) => item.label.startsWith("甲"))!;
  const [round] = (await details.get(moved.id)).interviews;
  await reminders.create(moved.id, { interviewRoundId: round!.id, title: "带简历", remindAt: "2027-01-04T06:00:00.000Z", status: "scheduled" });
  const { roundNumber, interviewType, scheduledAt, timezone, durationMinutes, status } = round!;
  await interviews.update(round!.id, { roundNumber, interviewType, scheduledAt: new Date(Date.parse(scheduledAt!) + 86_400_000).toISOString(), timezone, durationMinutes, status });
  assert.equal((await details.get(moved.id)).reminders[0]!.remindAt, "2027-01-05T06:00:00.000Z");
  const undone = await undoImport(outcome.created, ports, {});
  assert.deepEqual([undone.removed, undone.kept.map((item) => item.label)], [1, ["甲 · 后端"]]);
  assert.deepEqual([count("application"), count("interview_round"), count("job_description")], [1, 1, 1]);
  assert.equal((await details.get(moved.id)).reminders.length, 1);
});

test("an exported file comes back into an empty library as it was, and repeats nothing where it came from", async () => {
  const from = await world();
  const rows = plan(`${HEAD}\n=星河\t@后端\t2026-12-01\t一面\t内推\thttps://a.example/1\t上海\t+86 138\t-AB\t2027-01-05 14:00\t"=SUM(A1)\n带,逗号和""引号"""\n云帆\t产品\t\t挂了`);
  await importRecords(chosen(rows), from.ports, {}, undefined, NOW.getTime());
  const exportOf = async (source: typeof from, english: boolean) => {
    const overview = await source.details.overview();
    return sheetExport({ applications: (await source.all()).sort((a, b) => a.companyName.localeCompare(b.companyName)),
      interviews: overview.interviews, notes: overview.notes, places: new Map() }, english, NOW.getTime());
  };
  for (const english of [false, true]) {
    const file = await exportOf(from, english);
    assert.match(file, /'=星河,'@后端/u);
    assert.deepEqual(parseDelimited(file).flat().filter((cell) => /^[=+\-@]/u.test(cell)), []);
    const again = plan(file, await from.all());
    assert.equal(again.length, 2);
    assert.deepEqual(chosen(again), []);

    const to = await world();
    const back = await importRecords(chosen(plan(file)), to.ports, {}, undefined, NOW.getTime());
    assert.equal(back.created.length, 2);
    assert.equal(await exportOf(to, english), file);
  }
});

test("however a row is cut off, nothing of it is saved without the rest", async () => {
  // A kill, a full disk or a locked file between two writes: a later import leaves the company out as saved already.
  for (let writes = 0; writes < 5; writes += 1) {
    const { store, ports, all, details } = await world();
    let left = writes;
    for (const name of ["enqueue", "enqueueMany"] as const) {
      const write = store[name].bind(store) as (value: never) => never;
      store[name] = ((value: never) => {
        if (left-- <= 0) throw new Error("killed");
        return write(value);
      }) as never;
    }
    await importRecords(chosen(plan(`${HEAD}\n甲\t后端\t2026-12-01\t挂了\t\t\t\t\t\t2026-12-08 14:00\t聊得不错`)), ports, {}, undefined, NOW.getTime());
    for (const saved of await all()) {
      const detail = await details.get(saved.id);
      assert.deepEqual([saved.status, detail.interviews.length, detail.notes.length], ["rejected", 1, 1], `${writes} writes`);
    }
  }
});

test("what a table tells of long ago is no answer of this week, a refusal noted down now is", async () => {
  const { ports, all, details, applications } = await world();
  const rows = plan(`${HEAD}\n星河\t后端\t2026-03-01\t已拒\t\t\t\t\t\t2026-03-09 14:00\n北斗\t数据\t\t已拒\n长风\t产品\t\t二面\t\t\t\t\t\t2026-03-09 14:00`);
  assert.deepEqual((await importRecords(chosen(rows), ports, {}, undefined, NOW.getTime())).failed, []);
  const stats = async () => {
    const list = await all();
    const parts = await Promise.all(list.map((item) => details.get(item.id)));
    return applicationStats(list, parts.flatMap((item) => item.statusEvents), parts.flatMap((item) => item.interviews));
  };
  const imported = await stats();
  assert.deepEqual([imported.total, imported.replied, imported.thisWeek, imported.heardThisWeek], [3, 3, 0, 0]);
  const told = await applications.createApplication({ companyName: "云帆", roleName: "运营", deliveryMethod: "other", appliedAt: null });
  await applications.transitionApplication(told.id, { toStatus: "rejected", reason: "很遗憾，您未通过本次面试" });
  assert.deepEqual([(await stats()).thisWeek, (await stats()).heardThisWeek], [0, 1]);
});

test("an Offer the table told of is on the application, and the last day to answer counts", async () => {
  const { ports, all, count } = await world();
  const rows = plan(`公司\t岗位\t投递日期\t状态\t备注\n赤兔\t后端\t2026-11-05\toffer\t42K*15，12/31前答复`);
  const outcome = await importRecords(chosen(rows), ports, {}, undefined, NOW.getTime());
  assert.deepEqual(outcome.failed, []);
  const [saved] = await all();
  assert.deepEqual([saved!.status, saved!.offer?.salary, saved!.offer?.salaryMonths, saved!.offer?.replyBy],
    ["offer", 42_000, 15, "2026-12-31"]);
  assert.equal((await undoImport(outcome.created, ports, {})).removed, 1);
  assert.equal(count("application"), 0);
});
