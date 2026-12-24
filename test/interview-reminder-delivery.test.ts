import assert from "node:assert/strict";
import test from "node:test";

import {
  ReminderSchedulerCore, type ReminderNotificationPort,
} from "../src/desktop/main/tracker/reminder-scheduler-core.js";
import { ScheduledReminders } from "../src/desktop/main/tracker/scheduled-reminders.js";
import type { InterviewInput } from "../src/tracker/child-types.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import("../src/desktop/main/application-library/application-sync-store.js");
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");

const HOUR = 3_600_000;

/** The real store with an interview that starts in `hours`, and an app that can be closed and opened again. */
async function setup(hours: number) {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  const application = await applications.createApplication({
    companyName: "星河科技", roleName: "前端工程师", deliveryMethod: "manual",
  });
  const start = Date.now() + hours * HOUR;
  const input = (at: number): InterviewInput => ({
    roundNumber: 1, interviewType: "video", scheduledAt: new Date(at).toISOString(),
    timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled",
  });
  const interview = await interviews.create(application.id, input(start));
  const shown: string[] = [];
  const opened: string[] = [];
  let click: () => void = noop;
  const openApp = (now: () => number) => new ReminderSchedulerCore(
    new ScheduledReminders(reminders, interviews, store, now), store,
    { isMinimized: () => false, restore: noop, show: noop, focus: noop },
    (reminder, missed) => {
      shown.push(`${reminder.id.split(":").at(-1)}${missed ? " late" : ""}`);
      const port = { once(event: string, listener: () => void) {
        if (event === "show") port.shown = listener; else if (event === "click") click = listener;
        return port;
      }, shown: noop as () => void, show() { port.shown(); } };
      return port as unknown as ReminderNotificationPort;
    },
    () => new Date(now()), (reminder) => { opened.push(`${reminder.applicationId} ${reminder.interviewRoundId}`); },
  );
  return { application, click: () => click(), input, interview, interviews, openApp, opened, reminders, shown, start, store };
}

test("a saved interview reminds a day and an hour ahead, then asks for the result, each once", async () => {
  const app = await setup(72);
  let now = Date.now();
  const core = app.openApp(() => now);
  const passes = async (at: number) => { now = at; await core.scan(); await core.scan(); };
  await passes(app.start - 30 * HOUR);
  assert.deepEqual(app.shown, []);
  await passes(app.start - 24 * HOUR + 5_000);
  await passes(app.start - HOUR + 5_000);
  await passes(app.start + HOUR / 2);
  await passes(app.start + 2 * HOUR + 5_000);
  assert.deepEqual(app.shown, ["1440", "60", "result"]);
  app.click();
  assert.deepEqual(app.opened, [`${app.application.id} ${app.interview.id}`]);
  assert.deepEqual(await app.reminders.list(), [], "no reminder record was written");
});

test("an app opened late reports once, and not again after the next start", async () => {
  const app = await setup(72);
  const now = () => app.start - 20 * HOUR;
  await app.openApp(now).scan();
  await app.openApp(now).scan();
  assert.deepEqual(app.shown, ["1440 late"]);
});

test("a reminder of the user that was shown keeps the automatic one away, ticked off or put off", async () => {
  for (const [ahead, status] of [[1, "dismissed"], [24, "scheduled"]] as const) {
    const app = await setup(72);
    const remindAt = (hours: number) => new Date(app.start - hours * HOUR).toISOString();
    const own = await app.reminders.create(app.application.id,
      { interviewRoundId: app.interview.id, title: "带作品集", remindAt: remindAt(ahead), status: "scheduled" });
    const core = app.openApp(() => app.start - ahead * HOUR + 5_000);
    await core.scan();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal((await app.reminders.get(own.id)).status, "delivered");
    await app.reminders.update(own.id, { interviewRoundId: app.interview.id, title: "带作品集",
      remindAt: remindAt(status === "scheduled" ? ahead - 1 : ahead), status });
    await core.scan();
    assert.equal(app.shown.length, 1, `${status}: ${app.shown.join()}`);
    app.store.close();
  }
});

test("a moved interview reminds again at its new time; a muted or canceled one stays quiet", async () => {
  const app = await setup(72);
  await app.openApp(() => app.start - 24 * HOUR + 1_000).scan();
  const later = app.start + 48 * HOUR;
  await app.interviews.update(app.interview.id, app.input(later));
  await app.openApp(() => app.start - HOUR + 1_000).scan();
  assert.deepEqual(app.shown, ["1440"], "nothing is due at the old time");
  await app.openApp(() => later - 24 * HOUR + 1_000).scan();
  assert.deepEqual(app.shown, ["1440", "1440"]);

  app.store.muteInterview(app.interview.id, true);
  assert.deepEqual(app.store.mutedInterviews(), [app.interview.id]);
  await app.openApp(() => later - HOUR + 1_000).scan();
  assert.equal(app.shown.length, 2);
  app.store.muteInterview(app.interview.id, false);
  await app.interviews.update(app.interview.id, { ...app.input(later), status: "canceled" });
  await app.openApp(() => later - HOUR + 1_000).scan();
  assert.equal(app.shown.length, 2);
});
