import assert from "node:assert/strict";
import test from "node:test";

import { recentLocalDiagnostics } from "../src/diagnostics/local-event-log.js";
import type { Reminder } from "../src/tracker/child-types.js";
import {
  ReminderSchedulerCore,
  type ReminderNotificationPort,
} from "../src/desktop/main/tracker/reminder-scheduler-core.js";

const NOW = new Date("2026-07-29T16:00:00.000Z");

test("提醒 show 后写本地凭据与 delivered Outbox，并在同一版本只执行一次", async () => {
  const reminder = record("2026-07-29T15:59:00.000Z");
  const receipts = new Set<string>();
  const delivered: string[] = [];
  const notification = fakeNotification("show");
  const window = fakeWindow();
  const core = new ReminderSchedulerCore(
    { list: async () => [reminder], markDelivered: async (id) => {
      delivered.push(id); return { ...reminder, status: "delivered" };
    } },
    ledger(receipts), window,
    () => notification.port,
    () => NOW,
  );

  await core.scan();
  await core.scan();
  assert.equal(notification.shows, 1);
  assert.deepEqual(delivered, [reminder.id]);
  assert(receipts.has(`${reminder.id}\0${reminder.remindAt}`));
  notification.emit("click");
  assert.deepEqual(window.actions, ["restore", "show", "focus"]);
});

test("通知 failed 不写送达凭据，并允许下一轮重试", async () => {
  const reminder = record("2026-07-29T15:59:00.000Z");
  const receipts = new Set<string>();
  let notifications = 0;
  const core = new ReminderSchedulerCore(
    { list: async () => [reminder], markDelivered: async () => reminder },
    ledger(receipts), fakeWindow(),
    () => { notifications += 1; return fakeNotification("failed").port; },
    () => NOW,
  );
  await core.scan();
  await core.scan();
  assert.equal(notifications, 2);
  assert.equal(receipts.size, 0);
});

test("超过 24 小时与父记录删除的提醒不创建系统通知", async () => {
  const old = record("2026-07-28T15:59:59.000Z");
  let notifications = 0;
  const deletedLedger = ledger(new Set(), "delete");
  const core = new ReminderSchedulerCore(
    { list: async () => [old], markDelivered: async () => old },
    deletedLedger, fakeWindow(),
    () => { notifications += 1; return fakeNotification("show").port; },
    () => NOW,
  );
  await core.scan();
  assert.equal(notifications, 0);
});

test("准点扫描到的提醒不标记为错过，晚于宽限期才标记为错过", async () => {
  const titles: boolean[] = [];
  for (const remindAt of ["2026-07-29T15:59:45.000Z", "2026-07-29T15:30:00.000Z"]) {
    const reminder = record(remindAt);
    const core = new ReminderSchedulerCore(
      { list: async () => [reminder], markDelivered: async () => reminder },
      ledger(new Set()), fakeWindow(),
      (_reminder, missed) => { titles.push(missed); return fakeNotification("show").port; },
      () => NOW,
    );
    await core.scan();
  }
  // 15 s after remindAt is a normal scan delay; 30 min late is a missed reminder.
  assert.deepEqual(titles, [false, true]);
});

test("a notification that outlives its window neither crashes on a click nor on its late show event", async () => {
  const reminder = record("2026-07-29T15:59:45.000Z");
  const listeners = new Map<string, () => void>();
  const port = {
    once(event: string, listener: () => void) { listeners.set(event, listener); return port; },
    show: () => undefined,
  } as unknown as ReminderNotificationPort;
  const gone = (): never => { throw new Error("Object has been destroyed"); };
  let opened = 0;
  const core = new ReminderSchedulerCore(
    { list: async () => [reminder], markDelivered: async () => reminder },
    { ...ledger(new Set()), recordReminderDelivery: () => { throw new Error("database is not open"); } },
    { isDestroyed: () => true, isMinimized: gone, restore: gone, show: gone, focus: gone },
    () => port, () => NOW, () => { opened += 1; },
  );
  await core.scan();
  core.dispose();
  listeners.get("show")!();
  listeners.get("click")!();
  assert.equal(opened, 0);
});

test("many reminders missed while the app was closed come as one notification, a few one by one", async () => {
  for (const [missed, expected] of [[3, [0, 0, 0, 0]], [30, [0, 29]]] as const) {
    const receipts = new Set<string>();
    const delivered: string[] = [];
    const shown: Array<[title: string, others: number]> = [];
    const onTime = { ...record("2026-07-29T15:59:50.000Z", "now"), title: "now" };
    const late = Array.from({ length: missed }, (_, index) => ({
      ...record(new Date(NOW.getTime() - (missed - index) * 600_000).toISOString(), `late-${index}`), title: `late ${index}`,
    }));
    const opened: string[] = [];
    let last = fakeNotification("show");
    const core = new ReminderSchedulerCore(
      { list: async () => [...late, onTime], markDelivered: async (id) => { delivered.push(id); return onTime; } },
      ledger(receipts), fakeWindow(),
      (reminder, _missed, others) => { shown.push([reminder.title, others]); return (last = fakeNotification("show")).port; },
      () => NOW, (reminder) => { opened.push(reminder.id); },
    );
    await core.scan();
    await core.scan();
    assert.deepEqual(shown.map(([, others]) => others), expected);
    assert.equal(receipts.size, missed + 1, "every one of them counts as delivered");
    assert.equal(delivered.length, missed + 1);
    if (missed === 30) {
      assert.equal(shown[1]![0], "late 29", "the newest of them is named");
      last.emit("click");
      assert.deepEqual(opened, ["late-29"]);
    }
  }
});

test("a summary that could not be shown is tried again with all of its reminders", async () => {
  const receipts = new Set<string>();
  const late = Array.from({ length: 5 }, (_, index) => record("2026-07-29T15:00:00.000Z", `late-${index}`));
  const others: number[] = [];
  const core = new ReminderSchedulerCore(
    { list: async () => late, markDelivered: async () => late[0]! }, ledger(receipts), fakeWindow(),
    (_reminder, _missed, more) => { others.push(more); return fakeNotification("failed").port; }, () => NOW,
  );
  await core.scan();
  await core.scan();
  assert.deepEqual(others, [4, 4]);
  assert.equal(receipts.size, 0);
});

function record(remindAt: string, id = "reminder"): Reminder {
  return {
    id, applicationId: "application", interviewRoundId: null,
    title: "Follow up", remindAt, status: "scheduled", deliveredAt: null,
    entityVersion: 1, createdAt: remindAt, updatedAt: remindAt,
    deletedAt: null, syncStatus: "clean",
  };
}

function ledger(receipts: Set<string>, operation: "upsert" | "delete" = "upsert") {
  return {
    getEntity: () => ({ operation }),
    hasReminderDelivery: (id: string, remindAt: string) => receipts.has(`${id}\0${remindAt}`),
    recordReminderDelivery: (id: string, remindAt: string) => receipts.add(`${id}\0${remindAt}`),
  };
}

function fakeWindow() {
  const actions: string[] = [];
  return {
    actions, isMinimized: () => true,
    restore: () => { actions.push("restore"); },
    show: () => { actions.push("show"); },
    focus: () => { actions.push("focus"); },
  };
}

function fakeNotification(result: "show" | "failed") {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const state = { shows: 0 };
  const port = {
    once(event: string, listener: (...args: unknown[]) => void) {
      listeners.set(event, listener); return port;
    },
    show() {
      state.shows += 1;
      if (result === "show") listeners.get("show")?.();
      else listeners.get("failed")?.(undefined, "not available");
    },
  } as ReminderNotificationPort;
  return {
    port,
    get shows() { return state.shows; },
    emit: (event: "click") => listeners.get(event)?.(),
  };
}

test("the local log says that a notification was created, and that the system refused one, without its text", async () => {
  const before = recentLocalDiagnostics(200).length;
  for (const outcome of ["show", "failed"] as const) {
    const reminder = record("2026-07-29T15:59:00.000Z");
    const core = new ReminderSchedulerCore(
      { list: async () => [reminder], markDelivered: async () => reminder },
      ledger(new Set()), fakeWindow(), () => fakeNotification(outcome).port, () => NOW,
    );
    await core.scan();
  }
  const events = recentLocalDiagnostics(200).slice(before).filter((event) => event.action === "reminder");
  assert.deepEqual(events.map((event) => event.phase), ["started", "success", "started", "failure"]);
  assert.deepEqual(events[0]?.detail, { count: 1, missed: false });
  assert(!JSON.stringify(events).includes(record("2026-07-29T15:59:00.000Z").title));
});
