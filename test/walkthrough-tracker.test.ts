import assert from "node:assert/strict";
import test from "node:test";

import { applicationStats } from "../src/tracker/application-stats.js";
import { silenced } from "../src/tracker/deadline-reminders.js";
import { answeredOffer } from "../src/tracker/deadlines.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";

const NOW = Date.parse("2026-12-25T10:00:00.000Z");
const application = (over: Record<string, unknown> = {}) => ({ id: "a", companyName: "沧海支付", roleName: "后端", status: "offer",
  appliedAt: "2026-12-01T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", offer: null, ...over }) as any;
const offer = (decision: string) => ({ decision, replyBy: null });
const booking = { id: "r", applicationId: "a", title: "选面试时间", link: "https://x.example/book", dueAt: null,
  remindAt: "2026-12-26T01:00:00.000Z", createdAt: "2026-12-20T00:00:00.000Z", status: "scheduled" } as any;
const task = { ...booking, id: "t", title: "交材料", link: null, dueAt: "2026-12-27T00:00:00.000Z", remindAt: "2026-12-25T01:00:00.000Z" };

test("an answered offer leaves no interview time to pick", () => {
  const agenda = (app: unknown) => todayAgenda({ applications: [app as any], jobs: [], now: NOW, days: {} as any,
    detail: { statusEvents: [], interviews: [], notes: [], reminders: [booking] } });
  assert.equal(agenda(application({ offer: offer("pending") })).booking.length, 1);
  for (const decision of ["declined", "accepted"]) {
    const closed = application({ offer: offer(decision) });
    assert.equal(agenda(closed).booking.length, 0, decision);
    assert.equal(silenced(booking, closed, new Set()), true, decision);
  }
  // What the user still has to hand in after saying yes stays.
  assert.equal(answeredOffer(task, application({ offer: offer("accepted") })), false);
  assert.equal(answeredOffer(task, application({ offer: offer("declined") })), true);
});

test("a page to book an interview on is an answer of the employer", () => {
  const stats = applicationStats([application({ status: "applied" })], [], [], NOW, [booking]);
  assert.equal(stats.replied, 1);
});
