import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { NoticeUndo } from "../src/desktop/main/mail-connections/notice-undo.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { SyncEntityType } from "../src/sync/types.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { standingStatusEvents } from "../src/tracker/status-history.js";
import type { ApplicationStatus } from "../src/tracker/types.js";
import { NOW, noticeDialog } from "./support/notice-tracker.js";
import { noop } from "./support/tracker-real-store.js";

const KINDS: SyncEntityType[] = ["job_description", "application", "interview_round", "reminder", "application_note"];
const OLD = "2026-12-28T14:00:00+08:00";
const INVITE = "【星河科技】邀请您参加后端开发工程师岗位的视频面试，时间：12月28日 14:00。请在12月27日18:00前回复确认。";
const MOVED = "【星河科技】原定于12月28日14:00的面试改为12月29日16:30，请知悉。";
const CANCELED = "【星河科技】原定于12月28日14:00的面试取消，请知悉。";
const TEST_LINK = "【星河科技】感谢您投递后端开发工程师岗位，请在12月28日18:00前完成在线测评。";
const OFFER = "【星河科技】张同学，我们决定录用您为后端开发工程师。月薪 25,000 元，15 薪。请于12月30日前回复。";
const REJECTED = "【星河科技】很遗憾地通知您，您应聘的后端开发工程师岗位未通过筛选，感谢您的关注。";
const RECEIVED = "【星河科技】我们已收到您投递的后端开发工程师岗位简历。";

type World = Awaited<ReturnType<typeof noticeDialog>>;

/** Every record that is there, without the status history, which keeps what happened. */
function everything(store: LocalSyncStore): unknown[] {
  return KINDS.flatMap((kind) => store.listEntities(kind).filter((item) => item.operation !== "delete")
    .map((item) => ({ kind, id: item.entityId, payload: JSON.parse(JSON.stringify(item.payload)) })))
    .sort((a, b) => `${a.kind}${a.id}`.localeCompare(`${b.kind}${b.id}`));
}

async function world(status: ApplicationStatus | null = "applied", withInterview = false) {
  const value = await noticeDialog();
  if (!status) return { ...value, id: "" };
  const { id } = await value.apply("星河科技", "后端开发工程师", status);
  if (withInterview) {
    const round = await value.interview(id, OLD);
    await value.reminders.create(id, { interviewRoundId: round.id, title: "出发", remindAt: "2026-12-28T13:00:00+08:00", status: "scheduled" });
  }
  return { ...value, id };
}

async function save(value: World, text: string, target?: { companyName: string; roleName: string }) {
  const view = await value.notices.check({ text, ...target ? { target } : {} });
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  const saved = await value.notices.save(view.update.id, view.offer?.values);
  assert.ok(saved.undoId, "this save can be taken back");
  return saved;
}

const CASES: [name: string, text: string, status: ApplicationStatus | null, interview: boolean][] = [
  ["an invitation with a day to answer", INVITE, "applied", false],
  ["a moved interview", MOVED, "interviewing", true],
  ["a canceled interview", CANCELED, "interviewing", true],
  ["a test with a deadline", TEST_LINK, "applied", false],
  ["an offer", OFFER, "interviewing", true],
  ["a rejection", REJECTED, "interviewing", true],
  ["the word that the application arrived", RECEIVED, "applied", false],
  ["only a deadline, for a test in the middle of the interviews", TEST_LINK, "interviewing", true],
  ["a new application", INVITE, null, false],
];
for (const [name, text, status, interview] of CASES) {
  test(`${name} that was saved and taken back leaves every record as before`, async () => {
    const value = await world(status, interview);
    if (name.startsWith("the word")) {
      const current = await value.applications.getApplication(value.id);
      await value.applications.updateApplication(value.id, { ...current, pendingConfirmation: true });
    }
    const before = everything(value.store);
    const saved = await save(value, text, status ? undefined : { companyName: "星河科技", roleName: "后端开发工程师" });
    assert.notDeepEqual(everything(value.store), before, "the notice changed something");
    const result = await value.notices.undo(saved.undoId!);
    assert.equal(result.status, "undone", JSON.stringify(result));
    assert.deepEqual(everything(value.store), before);
    if (status) {
      const events = await value.statusEvents(value.id);
      assert.equal(standing(events), status);
    }
    // The same notice can be saved again, and taken back again.
    const again = await save(value, text, status ? undefined : { companyName: "星河科技", roleName: "后端开发工程师" });
    assert.notDeepEqual(everything(value.store), before);
    assert.equal((await value.notices.undo(again.undoId!)).status, "undone");
    assert.deepEqual(everything(value.store), before);
  });
}

function standing(events: Awaited<ReturnType<World["statusEvents"]>>): ApplicationStatus {
  return standingStatusEvents(events).at(-1)?.toStatus ?? "applied";
}

test("offer terms written by the user go back to what they were", async () => {
  const value = await world("offer");
  const current = await value.applications.getApplication(value.id);
  await value.applications.updateApplication(value.id, { ...current, offer: { ...emptyOffer(), city: "北京" } });
  const before = everything(value.store);
  const saved = await save(value, OFFER);
  assert.equal((await value.applications.getApplication(value.id)).offer?.salary, 25_000);
  await value.notices.undo(saved.undoId!);
  assert.deepEqual(everything(value.store), before);
});

// No pasted notice marks a round as done today; the records go back all the same.
test("an interview that a save marked as done is open again", async () => {
  const value = await world("interviewing", true);
  const before = everything(value.store);
  const undo = new NoticeUndo(value.store, noop);
  let keep!: () => void;
  await value.applications.atomically(async () => {
    const [round] = await value.interviews.list();
    await value.interviews.update(round!.id, { ...round!, status: "completed" });
    keep = undo.observe("done");
  });
  keep();
  assert.equal((await undo.undo("done")).status, "undone");
  assert.deepEqual(everything(value.store), before);
});

test("a reminder of the notice that already came up is taken back all the same", async () => {
  const value = await world("applied");
  const before = everything(value.store);
  const saved = await save(value, TEST_LINK);
  const [reminder] = await value.reminders.list(value.id);
  await value.reminders.markDelivered(reminder!.id, new Date(NOW).toISOString());
  assert.equal((await value.notices.undo(saved.undoId!)).status, "undone");
  assert.deepEqual(everything(value.store), before);
});

type Change = (value: World & { id: string }) => Promise<unknown>;
const CHANGES: [name: string, parts: string[], change: Change][] = [
  ["the user moved the interview", ["interview"], async (value) => {
    const [round] = await value.interviews.list();
    await value.interviews.update(round!.id, { ...round!, scheduledAt: "2026-12-30T09:00:00+08:00" });
  }],
  ["the user added a note", ["note"], (value) => value.notes.create(value.id, { noteType: "general", content: "电话聊过" })],
  ["the user added a reminder", ["reminder"], (value) => value.reminders.create(value.id,
    { title: "准备", remindAt: "2026-12-27T09:00:00+08:00", status: "scheduled" })],
  ["the user put a reminder off", ["reminder"], async (value) => {
    const [reminder] = await value.reminders.list();
    await value.reminders.update(reminder!.id, { ...reminder!, remindAt: "2026-12-29T08:00:00.000Z" });
  }],
  ["the status changed", ["status"], (value) => value.applications.transitionApplication(value.id, { toStatus: "rejected" })],
  ["a contact was written down", ["application"], async (value) => {
    const current = await value.applications.getApplication(value.id);
    await value.applications.updateApplication(value.id, { ...current, contact: "王工" });
  }],
  ["the interview was deleted", ["interview"], async (value) => value.interviews.delete((await value.interviews.list())[0]!.id)],
  ["another notice was saved", ["interview"], (value) =>
    save(value, "【星河科技】原定于12月29日16:30的面试改为12月30日10:00，请知悉。")],
  ["the application was deleted", ["deleted"], (value) => value.applications.deleteApplication(value.id)],
];
for (const [name, parts, change] of CHANGES) {
  test(`nothing is taken back once ${name}`, async () => {
    const value = await world("interviewing", true);
    const saved = await save(value, MOVED);
    await change(value);
    const before = everything(value.store);
    const result = await value.notices.undo(saved.undoId!);
    assert.equal(result.status, "changed", JSON.stringify(result));
    assert.ok(result.status === "changed" && parts.every((part) => result.parts.includes(part as never)), JSON.stringify(result));
    assert.equal(result.status === "changed" && result.applicationId, value.id);
    assert.deepEqual(everything(value.store), before, "what came later stays");
  });
}

test("a new application the user put something on stays, and so does its new job once it has a description", async () => {
  for (const use of ["note", "description"]) {
    const value = await world(null);
    const saved = await save(value, INVITE, { companyName: "星河科技", roleName: "后端开发工程师" });
    const application = await value.applications.getApplication(saved.applicationId);
    if (use === "note") await value.notes.create(application.id, { noteType: "general", content: "内推" });
    else await value.jobs.updateJd(application.jdId!, { title: "后端开发工程师", company: "星河科技", location: null,
      sourceUrl: null, rawText: "负责服务端开发", required: [], preferred: [] }, randomUUID());
    const before = everything(value.store);
    assert.equal((await value.notices.undo(saved.undoId!)).status, "changed", use);
    assert.deepEqual(everything(value.store), before);
  }
});

test("a change to another application or to the saved job does not stand in the way", async () => {
  const value = await world("interviewing", true);
  const other = await value.apply("北斗数据", "数据分析师");
  const saved = await save(value, MOVED);
  await value.notes.create(other.id, { noteType: "general", content: "无关" });
  assert.equal((await value.notices.undo(saved.undoId!)).status, "undone");
});

test("two presses take it back once, and a third finds nothing", async () => {
  const value = await world("applied");
  const before = everything(value.store);
  const saved = await save(value, INVITE);
  const both = await Promise.all([value.notices.undo(saved.undoId!), value.notices.undo(saved.undoId!)]);
  assert.deepEqual(both.map((item) => item.status), ["undone", "undone"]);
  assert.deepEqual(everything(value.store), before);
  assert.equal((await value.notices.undo(saved.undoId!)).status, "gone");
  assert.equal((await value.statusEvents(value.id)).filter((event) => event.correction).length, 1);
  await assert.rejects(value.notices.save(saved.undoId!), /确认内容已失效/u);
});

/** The disk is full after this many records of the next transactions; undefined: it has room again. */
function diskFullAfter(store: LocalSyncStore, records: number | undefined): void {
  const database = Reflect.get(store, "database") as { exec(sql: string): void };
  database.exec("DROP TRIGGER IF EXISTS disk_full; DROP TABLE IF EXISTS temp.room;");
  if (records === undefined) return;
  database.exec(`CREATE TEMP TABLE room (left INTEGER); INSERT INTO room VALUES (${records});
    CREATE TEMP TRIGGER disk_full BEFORE INSERT ON sync_entities BEGIN
      SELECT RAISE(ABORT, 'disk full') WHERE (SELECT left FROM room) = 0; UPDATE room SET left = left - 1; END;`);
}

test("a disk that is full at any record of an undo leaves the saved notice whole, and it can be tried again", async () => {
  for (const [text, status, target] of [[CANCELED, "applied", undefined], [OFFER, "interviewing", undefined],
    [INVITE, null, { companyName: "星河科技", roleName: "后端开发工程师" }]] as const) {
    const value = await world(status, status !== null);
    const before = everything(value.store);
    const saved = await save(value, text, target);
    const after = everything(value.store);
    const events = await value.statusEvents(saved.applicationId);
    for (let records = 0; ; records += 1) {
      diskFullAfter(value.store, records);
      const result = await value.notices.undo(saved.undoId!).catch((cause: Error) => cause);
      diskFullAfter(value.store, undefined);
      if (!(result instanceof Error)) {
        assert.ok(records > 1, "an undo writes several records");
        break;
      }
      assert.match(result.message, /disk full/u);
      assert.deepEqual(everything(value.store), after);
      assert.deepEqual(await value.statusEvents(saved.applicationId), events);
    }
    assert.deepEqual(everything(value.store), before);
  }
});

test("what is written while an undo runs is never lost, at whatever moment it comes", async () => {
  for (let moment = 0; moment < 16; moment += 1) {
    const value = await world(null);
    const saved = await save(value, INVITE, { companyName: "星河科技", roleName: "后端开发工程师" });
    const undoing = value.notices.undo(saved.undoId!);
    for (let step = 0; step < moment; step += 1) await null;
    const note = await value.notes.create(saved.applicationId, { noteType: "general", content: "内推" }).catch(() => undefined);
    const { status } = await undoing;
    // Written before the undo it keeps the application; after it there is nothing to write on.
    assert.deepEqual([status, (await value.notes.list()).length], note ? ["changed", 1] : ["undone", 0], `after ${moment} steps`);
  }
  for (let moment = 0; moment < 16; moment += 1) {
    const value = await world("interviewing", true);
    const [round] = await value.interviews.list();
    const saved = await save(value, MOVED);
    const undoing = value.notices.undo(saved.undoId!);
    for (let step = 0; step < moment; step += 1) await null;
    await value.interviews.update(round!.id, { ...round!, scheduledAt: "2026-12-30T09:00:00+08:00" });
    assert.ok(["changed", "undone"].includes((await undoing).status));
    assert.equal((await value.interviews.get(round!.id)).scheduledAt, "2026-12-30T01:00:00.000Z", `after ${moment} steps`);
  }
});

test("reminders the user closed, or that came up before the save, are as they were", async () => {
  for (const text of [MOVED, CANCELED, REJECTED]) {
    const value = await world("interviewing", true);
    const [round] = await value.interviews.list();
    const add = (title: string, remindAt: string) =>
      value.reminders.create(value.id, { interviewRoundId: round!.id, title, remindAt, status: "scheduled" });
    const closed = await add("自己关掉的", "2026-12-28T12:00:00+08:00");
    await value.reminders.update(closed.id, { ...closed, status: "canceled" });
    await value.reminders.markDelivered((await add("弹过的", "2026-12-24T01:00:00Z")).id, "2026-12-24T01:00:01.000Z");
    const before = everything(value.store);
    const saved = await save(value, text);
    assert.equal((await value.notices.undo(saved.undoId!)).status, "undone");
    assert.deepEqual(everything(value.store), before);
  }
});

test("the job of a new application stays when it was there before, or something else needs it", async () => {
  const target = { companyName: "星河科技", roleName: "后端开发工程师" };
  const jobs = async (value: World) => (await value.jobs.listJds({ limit: 10 })).items.length;
  for (const use of ["saved before", "another application", "a message"] as const) {
    const value = await world(null);
    if (use === "saved before") await value.jobs.createJd({ title: target.roleName, company: target.companyName, rawText: "岗位描述" });
    const saved = await save(value, INVITE, target);
    const { jdId } = await value.applications.getApplication(saved.applicationId);
    if (use === "a message") value.wroteFor.add(jdId!);
    if (use === "another application") await value.applications.createApplication({ jdId, ...target, deliveryMethod: "manual", appliedAt: null });
    assert.equal((await value.notices.undo(saved.undoId!)).status, "undone", use);
    assert.equal(value.applications.exists(saved.applicationId), false);
    assert.equal(await jobs(value), 1, use);
  }
});

test("a write that fails outside of the database takes back nothing either", async () => {
  for (const [text, status, target] of [[INVITE, "applied", undefined],
    [INVITE, null, { companyName: "星河科技", roleName: "后端开发工程师" }]] as const) {
    const value = await world(status);
    const before = everything(value.store);
    const saved = await save(value, text, target);
    const after = everything(value.store);
    const { enqueueMany } = value.store;
    value.store.enqueueMany = () => { throw new Error("disk full"); };
    await assert.rejects(value.notices.undo(saved.undoId!), /disk full/u);
    value.store.enqueueMany = enqueueMany;
    assert.deepEqual(everything(value.store), after);
    assert.equal((await value.notices.undo(saved.undoId!)).status, "undone");
    assert.deepEqual(everything(value.store), before);
  }
});

test("the answer names the interviews that went away, came back or moved", async () => {
  const added = await world("applied");
  const invited = await added.notices.undo((await save(added, INVITE)).undoId!);
  assert.ok(invited.status === "undone" && invited.removed.length === 1);
  const value = await world("interviewing", true);
  const [round] = await value.interviews.list();
  const canceled = await value.notices.undo((await save(value, CANCELED)).undoId!);
  assert.ok(canceled.status === "undone");
  assert.deepEqual([canceled.removed, canceled.restored, canceled.revived], [[], [round!.id], [round!.id]]);
});

test("a save that wrote nothing has nothing to take back", async () => {
  const value = await world("applied");
  assert.equal((await value.notices.undo("nothing")).status, "gone");
});
