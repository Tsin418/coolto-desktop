import assert from "node:assert/strict";
import test from "node:test";

import { applicationStats } from "../src/tracker/application-stats.js";
import { silenced } from "../src/tracker/deadline-reminders.js";
import { answeredOffer } from "../src/tracker/deadlines.js";
import { planRows } from "../src/tracker/sheet/plan.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";

const NOW = Date.parse("2026-12-25T10:00:00.000Z");
const application = (over: Record<string, unknown> = {}) => ({ id: "a", companyName: "沧海支付", roleName: "后端", status: "offer",
  appliedAt: "2026-12-01T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", offer: null, ...over }) as any;
const offer = (decision: string) => ({ decision, replyBy: null, ...(decision === "pending" ? {} : { decidedAt: "2026-12-24T00:00:00.000Z" }) });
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

test("the row of a job that got further is the one imported, and keeps what the other said", () => {
  const columns = ["company", "role", "status", "link"] as const;
  const [first, later] = planRows([["北辰云", "后端", "已沟通", "https://x.example/1"], ["北辰云", "后端", "一面", ""]], columns, []);
  assert.deepEqual([first!.chosen, later!.chosen], [false, true]);
  assert.deepEqual(first!.problems, ["duplicate_in_table"]);
  assert.equal(later!.record.status, "interviewing");
  assert.equal(later!.record.targetUrl, "https://x.example/1");
  assert.match(later!.record.note, /已沟通[\s\S]*一面/u);
  const [kept, repeat] = planRows([["北辰云", "后端", "一面", ""], ["北辰云", "后端", "二面", ""]], columns, []);
  assert.deepEqual([kept!.chosen, repeat!.chosen], [true, false]);
  assert.match(kept!.record.note, /一面[\s\S]*二面/u);
});

test("two rows of one job lose nothing, in whichever order they stand", () => {
  const columns = ["company", "role", "status", "interviewAt", "salary", "contact", "note"] as const;
  const plan = (...rows: string[][]) => planRows(rows, columns, [], new Date(NOW));
  const chosen = (rows: ReturnType<typeof plan>) => {
    const left = rows.filter((row) => row.chosen);
    assert.equal(left.length, 1);
    return left[0]!.record;
  };
  const first = ["北辰云", "后端", "一面", "2026-12-28 10:00", "", "", ""];
  const second = ["北辰云", "后端", "二面", "2026-12-30 15:00", "30K", "王女士", "带作品集"];
  for (const rows of [[first, second], [second, first]]) {
    const record = chosen(plan(...rows));
    assert.equal(record.interview?.at, new Date(2026, 11, 30, 15).toISOString());
    assert.equal(record.contact, "王女士");
    for (const said of ["2026-12-28 10:00", "薪资：30K", "带作品集"]) assert.ok(record.note.includes(said), said);
  }
  const quiet = chosen(plan(["北辰云", "后端", "已投递", "", "", "", ""], ["北辰云", "后端", "已投递", "", "30K", "王女士", "带作品集"]));
  assert.deepEqual([quiet.contact, quiet.note.includes("薪资：30K")], ["王女士", true]);
  // Looked at in one row, applied for in the other.
  for (const rows of [[["北辰云", "后端", "感兴趣", "", "", "", ""], ["北辰云", "后端", "已投递", "", "", "", ""]],
    [["北辰云", "后端", "已投递", "", "", "", ""], ["北辰云", "后端", "感兴趣", "", "", "", ""]]]) assert.equal(chosen(plan(...rows)).status, "applied");
});

test("what an employer asks for after the answer is still to do", () => {
  const later = { createdAt: "2026-12-25T08:00:00.000Z" };
  for (const decision of ["accepted", "declined"]) {
    const closed = application({ offer: offer(decision) });
    for (const item of [{ ...booking, ...later }, { ...task, ...later }]) {
      assert.equal(answeredOffer(item, closed), false, `${decision}: ${item.title}`);
      assert.equal(silenced(item, closed, new Set()), false);
    }
  }
  // A page to hand in papers on came with the offer.
  assert.equal(answeredOffer({ ...task, link: "https://x.example/papers" }, application({ offer: offer("accepted") })), false);
});

test("a row taken out of the preview repeats nothing any more", () => {
  const rows = [["北辰云", "后端", "已投递"], ["北辰云", "后端", "一面"]];
  const plan = (removed: number[]) => planRows(rows, ["company", "role", "status"], [], new Date(NOW), { removed: new Set(removed) });
  assert.deepEqual(plan([]).map((row) => row.chosen), [false, true]);
  assert.equal(plan([1])[0]!.chosen, true);
  assert.equal(plan([0])[1]!.chosen, true);
});

test("setting the status of a repeated row takes in that row only", () => {
  const rows = [["青石软件", "后端", "已投递"], ["青石软件", "后端", "一面"]];
  const plan = (statuses: [number, "applied" | "offer"][]) => planRows(rows, ["company", "role", "status"], [], new Date(NOW), { statuses: new Map(statuses) });
  assert.deepEqual(plan([[1, "applied"]]).map((row) => row.chosen), [false, true]);
  assert.deepEqual(plan([[0, "applied"]]).map((row) => row.chosen), [true, false]);
  assert.deepEqual(plan([[0, "offer"], [1, "applied"]]).map((row) => row.chosen), [true, false]);
});

test("a row says when it takes in what the other one holds", () => {
  const columns = ["company", "role", "status", "contact"] as const;
  const plan = (first: string, second: string) => planRows([["甲一", "后端", "已投递", first], ["甲一", "后端", "一面", second]], columns, [], new Date(NOW));
  assert.deepEqual(plan("王HR", "").map((row) => Boolean(row.gained)), [false, true]);
  assert.deepEqual(plan("", "王HR").map((row) => Boolean(row.gained)), [false, false]);
});

test("what was done before an offer was declined stays in the calendar", async () => {
  const { calendarReminders } = await import("../src/desktop/renderer/src/tracker/application-calendar.js" as string) as { calendarReminders(a: unknown[], b: unknown[]): unknown[] };
  const declined = application({ offer: offer("declined") });
  assert.equal(calendarReminders([declined], [task]).length, 0);
  assert.equal(calendarReminders([declined], [{ ...task, status: "dismissed" }]).length, 1);
});
