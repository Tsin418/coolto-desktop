import assert from "node:assert/strict";
import test from "node:test";

import {
  ReminderSchedulerCore, type ReminderNotificationPort,
} from "../src/desktop/main/tracker/reminder-scheduler-core.js";
import { reminderInstant, reminderNotificationText } from "../src/tracker/reminder-schedule.js";
import type { Reminder } from "../src/tracker/child-types.js";
import { noop, openStore, ready } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");

const ZONES = ["America/New_York", "Asia/Shanghai", "Europe/Berlin", "UTC"];
const nine = (year: number, month: number, day: number) => new Date(year, month - 1, day, 9).toISOString();

async function inZones(run: () => Promise<void> | void): Promise<void> {
  const original = process.env.TZ;
  try {
    for (const zone of ZONES) { process.env.TZ = zone; await run(); }
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
}

async function setup() {
  const store = await openStore();
  const application = await new ApplicationSyncStore(store, noop, ready).createApplication({
    companyName: "Acme", roleName: "Backend", deliveryMethod: "manual",
  });
  return { store, applicationId: application.id, reminders: new ReminderSyncStore(store, noop, ready) };
}

// A day without a time used to be stored as UTC midnight: 08:00 in Shanghai, the evening before in New York.
test("a date-only reminder is due at 09:00 on that day by the user's clock", async () => {
  const { applicationId, reminders } = await setup();
  await inZones(async () => {
    // 8 March 2026 is the day the clocks change in New York, 29 March in Berlin.
    for (const [day, expected] of [
      ["2026-03-08", nine(2026, 3, 8)], ["2026-03-29", nine(2026, 3, 29)],
      ["2026-11-01", nine(2026, 11, 1)], ["2026-12-24", nine(2026, 12, 24)],
    ] as const) {
      const saved = await reminders.create(applicationId, { title: "Follow up", remindAt: day, status: "scheduled" });
      assert.equal(saved.remindAt, expected);
      assert.equal(new Date(saved.remindAt).getHours(), 9);
    }
  });
});

test("a wall time without a zone is the user's clock; an explicit instant is kept as given", async () => {
  await inZones(() => {
    assert.equal(reminderInstant("2026-03-12T14:30"), new Date(2026, 2, 12, 14, 30).toISOString());
    assert.equal(reminderInstant("2026-03-12T14:30:00+08:00"), "2026-03-12T14:30:00+08:00");
    assert.equal(reminderInstant("2026-03-12T06:30:00.000Z"), "2026-03-12T06:30:00.000Z");
  });
  for (const bad of ["2026-02-30", "next Friday", ""]) {
    assert.throws(() => reminderInstant(bad), /提醒时间无效/u);
  }
});

function scan(reminder: Reminder, now: Date) {
  const shown: boolean[] = [];
  const opened: string[] = [];
  let click = noop as () => void;
  const port = {
    once(event: string, listener: () => void) {
      if (event === "show") listener();
      if (event === "click") click = listener;
      return port;
    },
    show: noop,
  } as unknown as ReminderNotificationPort;
  const core = new ReminderSchedulerCore(
    { list: async () => [reminder], markDelivered: async () => reminder },
    { getEntity: () => ({ operation: "upsert" as const }), hasReminderDelivery: () => false, recordReminderDelivery: noop },
    { isMinimized: () => false, restore: noop, show: noop, focus: noop },
    (_reminder, missed) => { shown.push(missed); return port; },
    () => now,
    (value) => { opened.push(value.id); },
  );
  return { run: () => core.scan(), shown, opened, click: () => click() };
}

const saved = (remindAt: string, updatedAt: string): Reminder => ({
  id: "reminder-1", applicationId: "app-1", interviewRoundId: null, title: "Follow up", remindAt,
  status: "scheduled", deliveredAt: null, entityVersion: 1, createdAt: updatedAt, updatedAt,
  deletedAt: null, syncStatus: "clean",
});

test("a reminder for today set after 09:00 is shown at the next check, not dropped or called missed", async () => {
  const now = new Date(2026, 11, 22, 15, 0, 10);
  const today = scan(saved(nine(2026, 12, 22), new Date(2026, 11, 22, 15, 0).toISOString()), now);
  await today.run();
  assert.deepEqual(today.shown, [false]);
  // The computer was off at 09:00: this one really was missed.
  const missed = scan(saved(nine(2026, 12, 22), nine(2026, 12, 20)), now);
  await missed.run();
  assert.deepEqual(missed.shown, [true]);
});

test("clicking the notification opens the application it belongs to", async () => {
  const value = scan(saved(nine(2026, 12, 22), nine(2026, 12, 20)), new Date(2026, 11, 22, 9, 0, 5));
  await value.run();
  value.click();
  assert.deepEqual(value.opened, ["reminder-1"]);
});

test("the notification names the company and role", () => {
  assert.deepEqual(reminderNotificationText({ title: "Send thanks" }, false, { companyName: "Acme", roleName: "Backend" }),
    { title: "求职提醒", body: "Send thanks\nAcme · Backend" });
  assert.deepEqual(reminderNotificationText({ title: "Send thanks" }, true, undefined),
    { title: "错过的求职提醒", body: "Send thanks" });
});
