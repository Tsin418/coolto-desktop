import assert from "node:assert/strict";
import test from "node:test";

import { openStore, noop } from "./support/tracker-real-store.js";
import { deadlineNoticeText } from "../src/tracker/deadline-notice-text.js";
import { deadlineReminders } from "../src/tracker/deadline-reminders.js";
import { deadlines, offerKey, taskKey } from "../src/tracker/deadlines.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";
import { DEFAULT_FOLLOW_UP_DAYS } from "../src/tracker/today-follow-up.js";
import type { Reminder } from "../src/tracker/child-types.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const { ApplicationSyncStore } = await import("../src/desktop/main/application-library/application-sync-store.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { ScheduledReminders } = await import("../src/desktop/main/tracker/scheduled-reminders.js");

const at = (value: string) => Date.parse(value);
const offered = (decision: "pending" | "accepted" | "declined" = "pending") => ({
  id: "a1", status: "offer" as const, updatedAt: "2026-12-20T10:00:00", companyName: "星河科技", roleName: "前端",
  offer: { ...emptyOffer(), replyBy: "2026-12-30", decision },
});
const task = (value: Partial<Reminder> = {}): Reminder => ({
  id: "r1", applicationId: "a1", interviewRoundId: null, title: "完成笔试 · 2026-12-30 18:00",
  remindAt: new Date("2026-12-29T09:00:00").toISOString(), dueAt: new Date("2026-12-30T18:00:00").toISOString(),
  status: "scheduled", deliveredAt: null, entityVersion: 1, createdAt: "2026-12-20T10:00:00",
  updatedAt: "2026-12-20T10:00:00", deletedAt: null, syncStatus: "clean", ...value,
});
const derived = (input: Partial<Parameters<typeof deadlineReminders>[0]>) => deadlineReminders({
  applications: [offered()], reminders: [], muted: new Set(), now: at("2026-12-24T12:00:00"), ...input,
}).map((item) => `${item.id} ${new Date(item.remindAt).toLocaleString("sv-SE")}`);

test("an offer's last day reminds the morning before and that morning", () => {
  assert.deepEqual(derived({}),
    ["offer:a1:ahead 2026-12-29 09:00:00", "offer:a1:day 2026-12-30 09:00:00"]);
  // Closed until that morning: one notice, not two.
  assert.deepEqual(derived({ now: at("2026-12-30T10:00:00") }), ["offer:a1:day 2026-12-30 09:00:00"]);
});

test("an answered or switched-off offer says nothing", () => {
  for (const decision of ["accepted", "declined"] as const) {
    assert.deepEqual(derived({ applications: [offered(decision)] }), []);
  }
  assert.deepEqual(derived({ muted: new Set([offerKey("a1")]) }), []);
});

test("a task's deadline gets the morning of that day beside its saved reminder", () => {
  const interviewing = { ...offered(), status: "screening" as const, offer: null };
  assert.deepEqual(derived({ applications: [interviewing], reminders: [task()] }), ["due:r1:day 2026-12-30 09:00:00"]);
  assert.deepEqual(derived({ applications: [interviewing], reminders: [task()], muted: new Set([taskKey("r1")]) }), []);
  assert.deepEqual(derived({ applications: [interviewing], reminders: [task({ status: "dismissed" })] }), []);
});

test("the saved reply reminder of an offer is not said twice", () => {
  assert.deepEqual(derived({ reminders: [task({ title: "回复录用通知 · 2026-12-30" })] }), ["due:r1:day 2026-12-30 09:00:00"]);
  assert.deepEqual(deadlines([offered()], [task()]).map((item) => item.key), [offerKey("a1")]);
});

test("today lists offers and tasks that end within a week, each once", () => {
  const applications = [offered(), { ...offered(), id: "a2", status: "screening", offer: null }] as unknown as ApplicationRecord[];
  const agenda = todayAgenda({
    applications, jobs: [], days: DEFAULT_FOLLOW_UP_DAYS, now: at("2026-12-29T12:00:00"),
    detail: { statusEvents: [], interviews: [], notes: [], reminders: [task({ applicationId: "a2" })] },
  });
  assert.deepEqual(agenda.deadlines.map((item) => "deadline" in item && item.deadline.key), [taskKey("r1"), offerKey("a1")]);
  assert.deepEqual(agenda.reminders, []);
});

test("the scheduler gets the derived ones and drops the saved one of an answered offer", async () => {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const { id } = await applications.createApplication({ companyName: "星河科技", roleName: "前端", deliveryMethod: "manual" });
  await applications.transitionApplication(id, { toStatus: "offer" });
  const replyBy = "2099-07-10";
  const save = async (decision: "pending" | "declined") => {
    const record = await applications.getApplication(id);
    await applications.updateApplication(id, {
      jdId: record.jdId, resumeId: null, companyName: record.companyName, roleName: record.roleName,
      deliveryMethod: record.deliveryMethod, targetUrl: null, appliedAt: record.appliedAt, pendingConfirmation: false,
      companyBusiness: null, roleSummary: null, companyCulture: null, rejectionReason: null,
      offer: { ...emptyOffer(), replyBy, decision },
    });
  };
  await save("pending");
  const saved = await reminders.create(id, {
    title: "回复录用通知", remindAt: "2099-07-09T09:00:00", status: "scheduled", dueAt: "2099-07-10T10:00:00.000Z",
  });
  // An edit that says nothing about the deadline keeps it.
  assert.equal((await reminders.update(saved.id, { title: "回复录用通知", remindAt: saved.remindAt, status: "scheduled" })).dueAt,
    saved.dueAt);
  const scheduled = new ScheduledReminders(reminders, interviews, store);
  assert.ok((await scheduled.list()).some((item) => item.id === saved.id));
  await save("declined");
  assert.deepEqual(await scheduled.list(), []);
});

test("the system notification says what is due and when", () => {
  const application = { companyName: "星河科技", roleName: "前端" };
  assert.deepEqual(deadlineNoticeText({
    notice: { kind: "offer", sourceId: "a1", when: "ahead" }, due: "2026-12-30", application,
    now: at("2026-12-29T09:00:00"), language: "zh-CN",
  }), { title: "明天要答复 Offer", body: "星河科技 · 前端\n12月30日" });
  assert.equal(deadlineNoticeText({
    notice: { kind: "due", sourceId: "r1", when: "day" }, due: task().dueAt!, task: task(), application,
    now: at("2026-12-30T09:00:00"), language: "zh-CN",
  }).title, "今天截止：完成笔试");
});

test("switching an offer off, answering it or moving its last day also quiets the saved reminder", async () => {
  const { deadlineReminders, silenced } = await import("../src/tracker/deadline-reminders.js");
  const { deadlines } = await import("../src/tracker/deadlines.js");
  const now = new Date("2026-12-24T12:00:00").getTime();
  const offer = { replyBy: "2026-12-28", decision: "pending" };
  const app = { id: "a", status: "offer" as const, updatedAt: "2026-12-20T00:00:00.000Z", offer };
  const reminder = {
    id: "r", applicationId: "a", title: "回复录用通知 · 2026-12-28 18:00", status: "scheduled",
    remindAt: new Date("2026-12-27T09:00:00").toISOString(), createdAt: "2026-12-20T00:00:00.000Z",
    dueAt: new Date("2026-12-28T18:00:00").toISOString(),
  } as never;
  const derived = (application: typeof app, muted = new Set<string>()) =>
    deadlineReminders({ applications: [application], reminders: [reminder], muted, now });
  // Its own automatic ones are switched by the offer's bell.
  assert.deepEqual(derived(app, new Set(["offer:a"])), []);
  const moved = { ...app, offer: { replyBy: "2026-12-31", decision: "pending" } };
  assert.equal(silenced(reminder, moved, new Set()), true);
  assert.deepEqual(deadlines([moved], [reminder]).map((item) => item.key), ["offer:a"]);
  assert.ok(derived(moved).every((item) => item.id.startsWith("offer:a")));
  assert.equal(silenced(reminder, { ...moved, offer: { replyBy: "2026-12-31", decision: "accepted" } }, new Set()), true);
  assert.equal(silenced(reminder, { ...app, status: "rejected" as never }, new Set()), true);
  assert.equal(silenced(reminder, app, new Set()), false);
});
