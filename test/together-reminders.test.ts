/** A reminder comes up at the very moment the interview it is for is moved or called off. */
import assert from "node:assert/strict";
import test from "node:test";

import { ReminderSchedulerCore, type ReminderNotificationPort } from "../src/desktop/main/tracker/reminder-scheduler-core.js";
import { ScheduledReminders } from "../src/desktop/main/tracker/scheduled-reminders.js";
import type { Reminder, ReminderInput } from "../src/tracker/child-types.js";
import { noticeTracker, ZONE } from "./support/notice-tracker.js";
import { noop } from "./support/tracker-real-store.js";

const { InterviewProposalService } = await import("../src/desktop/main/tracker/interview-proposal-service.js");
const HOUR = 3_600_000;

/** The reminder of the user is due; the system has not said yet that its notification is up. */
async function atTheMoment() {
  const now = { value: Date.now() };
  const tracker = await noticeTracker([], { now: now.value });
  const { interviews, reminders, store } = tracker;
  const application = await tracker.apply("星河科技", "后端开发工程师", "interviewing");
  const start = now.value + 3 * HOUR;
  const interview = await tracker.interview(application.id, new Date(start).toISOString());
  const own = await reminders.create(application.id, {
    interviewRoundId: interview.id, title: "带身份证", remindAt: new Date(now.value + HOUR).toISOString(), status: "scheduled",
  } as ReminderInput);
  const shown: string[] = [];
  const waiting: (() => void)[] = [];
  const core = new ReminderSchedulerCore(new ScheduledReminders(reminders, interviews, store, () => now.value), store,
    { isMinimized: () => false, restore: noop, show: noop, focus: noop },
    (reminder: Reminder) => {
      shown.push(reminder.title || reminder.id.split(":").at(-1)!);
      const port = { once(event: string, listener: () => void) { if (event === "show") waiting.push(listener); return port; }, show: noop };
      return port as unknown as ReminderNotificationPort;
    }, () => new Date(now.value));
  const proposals = new InterviewProposalService(interviews);
  const save = async (change: { scheduledAt?: string; status?: "canceled" }) => {
    const proposal = await proposals.prepareUpdate(interview.id, {
      roundNumber: 1, interviewType: "video", scheduledAt: interview.scheduledAt, timezone: ZONE, durationMinutes: null,
      locationOrLink: null, interviewer: null, status: "scheduled", ...change,
    });
    await proposals.execute(proposal.id);
  };
  const systemShows = async () => { for (const show of waiting.splice(0)) show(); await new Promise((done) => setTimeout(done, 20)); };
  now.value += HOUR + 5_000;
  await core.scan();
  assert.ok(shown.includes("带身份证"), String(shown));
  return { core, interview, now, own, reminders, save, shown, start, systemShows };
}

test("an interview moved while its reminder comes up is reminded of again at the new time", async () => {
  const { core, now, own, reminders, save, shown, start, systemShows } = await atTheMoment();
  await save({ scheduledAt: new Date(start + 48 * HOUR).toISOString() });
  await systemShows();
  const moved = await reminders.get(own.id);
  assert.equal(moved.status, "scheduled");
  now.value = Date.parse(moved.remindAt) + 5_000;
  shown.length = 0;
  await core.scan();
  assert.ok(shown.includes("带身份证"), String(shown));
});

test("an interview called off while its reminder comes up keeps that reminder closed", async () => {
  const { own, reminders, save, systemShows } = await atTheMoment();
  await save({ status: "canceled" });
  const { status } = await reminders.get(own.id);
  assert.notEqual(status, "scheduled");
  await systemShows();
  assert.equal((await reminders.get(own.id)).status, status);
});
