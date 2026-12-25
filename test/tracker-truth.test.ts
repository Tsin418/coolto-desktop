/** What the tracker, the calendar, today and the exported table say has to be what is true. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";

import { sheetExport } from "../src/tracker/sheet/export-rows.js";
import { todayAgenda } from "../src/tracker/today-agenda.js";
import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, reminderRecord, settle,
} from "./support/tracker-sfc.js";

process.env.TZ = "Asia/Shanghai";
registerSfc(["ApplicationCard", "ApplicationCalendarView", "ApplicationWeekAgenda", "ApplicationSchedulePanel", "TodayInterviews", "TodaySection", "TodayLater"]);
let mutedIds: string[] = [];
(globalThis as any).window = { coolto: { tracker: { overview: async () => ({}), mutedInterviews: async () => mutedIds } } };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-17T02:00:00.000Z");
const at = (offset: number) => new Date(NOW + offset).toISOString();
const app = (id: string, over: Record<string, unknown> = {}) =>
  applicationRecord(id, { appliedAt: at(-3 * DAY), ...over });
const round = (id: string, applicationId: string, offset: number, over: Record<string, unknown> = {}) =>
  interviewRecord(id, { applicationId, scheduledAt: at(offset), updatedAt: at(-DAY), ...over });

function clock(t: TestContext): void {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: NOW });
}
async function mounted(t: TestContext, name: string, props: Record<string, unknown>, folder?: string) {
  const view = mountSfc(await loadComponent(name, folder), props);
  t.after(() => view.unmount());
  await settle();
  return view.root;
}

test("a rejected application's coming interview leaves the card, and returns with the status", async (t) => {
  clock(t);
  for (const [status, shown] of [["rejected", false], ["interviewing", true]] as const) {
    const root = await mounted(t, "ApplicationCard", {
      application: app("a", { status }), interviews: [round("iv", "a", 2 * DAY)], reminders: [],
    });
    assert.equal(/第 1 轮/u.test(root.text), shown, status);
  }
});

test("the calendar and the week drop the coming interview of a refusal and keep the past one", async (t) => {
  clock(t);
  for (const [status, coming] of [["rejected", false], ["interviewing", true]] as const) {
    const props = {
      applications: [app("甲公司", { status })], reminders: [],
      interviews: [round("past", "甲公司", -DAY, { roundNumber: 1 }), round("next", "甲公司", DAY, { roundNumber: 2 })],
    };
    for (const name of ["ApplicationCalendarView", "ApplicationWeekAgenda"]) {
      const root = await mounted(t, name, props);
      assert.equal(/第 2 轮/u.test(root.text), coming, `${name} ${status}`);
      assert.match(root.text, /第 1 轮/u, `${name} ${status} past`);
    }
  }
});

test("the calendar marks the day of applying as applying, and tells times on a 24 hour clock", async (t) => {
  clock(t);
  const root = await mounted(t, "ApplicationCalendarView", {
    applications: [app("甲公司", { status: "interviewing" })], reminders: [reminderRecord("r", { applicationId: "甲公司", remindAt: at(5 * HOUR) })],
    interviews: [round("next", "甲公司", 5 * HOUR)],
  });
  const chip = root.byClass("stage-interviewing")[0]!;
  assert.equal(chip.byTag("small")[0]!.text, "投递日");
  assert.match(chip.props.title, /投递日 · 面试/u);
  for (const kind of ["interview", "reminder"]) {
    assert.equal(root.byClass(kind)[0]!.byTag("small")[0]!.text, "15:00", kind);
  }
});

test("the exported table gives no interview time for a refusal, and words the reason in its language", () => {
  const source = {
    applications: [app("a", { status: "rejected", rejectionReason: "hc" }), app("b", { status: "rejected" })],
    interviews: [round("coming", "a", DAY), round("held", "b", -DAY), round("never", "b", DAY)],
    notes: [], places: new Map<string, string>(),
  };
  const [, first, second] = sheetExport(source, true, NOW).trim().split(/\r?\n/u) as [string, string, string];
  assert.doesNotMatch(first, /2026-12-18/u);
  assert.match(first, /Rejection reason: hc/u);
  assert.doesNotMatch(first, /拒绝原因/u);
  assert.match(second, /2026-12-16/u);
  assert.match(sheetExport(source, false, NOW), /拒绝原因：hc/u);
  const back = { ...source, applications: [app("a", { status: "interviewing" })] };
  assert.match(sheetExport(back, true, NOW), /2026-12-18/u);
});

test("proposed times count a refused employer's hour as free", async () => {
  const module = "../src/desktop/renderer/src/reply/reply-data.js";
  const { readReplyData } = await import(module);
  const applications = [app("mine"), app("no", { status: "rejected" }), app("yes")];
  const interviews = [round("dropped", "no", DAY), round("held", "no", -DAY), round("kept", "yes", DAY)];
  const data = await readReplyData({
    applications: { get: async () => applications[0], list: async () => ({ items: applications, nextCursor: null }) },
    tracker: { overview: async () => ({ interviews, notes: [], reminders: [], statusEvents: [] }) },
    profile: { get: async () => undefined }, apply: { get: async () => undefined },
    replySources: { get: async () => undefined },
  } as never, { applicationId: "mine" }, NOW);
  assert.deepEqual(data.interviews.map((item: { id: string }) => item.id), ["held", "kept"]);
});

test("the reminders section says which automatic reminders an interview has", async (t) => {
  clock(t);
  const text = async (interviews: unknown[], over: Record<string, unknown> = {}) =>
    (await mounted(t, "ApplicationSchedulePanel", { interviews, reminders: [], ...over })).text;
  const both = await text([round("iv", "a", 3 * DAY)]);
  assert.match(both, /面试会自动提醒：提前 1 天和 1 小时/u);
  assert.doesNotMatch(both, /尚未设置提醒/u);
  assert.match(await text([round("iv", "a", 5 * HOUR)]), /面试会自动提醒：提前 1 小时。/u);
  assert.match(await text([round("iv", "a", 3 * DAY)], { closed: true }), /尚未设置提醒/u);
  assert.match(await text([round("iv", "a", -DAY)]), /尚未设置提醒/u);
  mutedIds = ["off"];
  assert.match(await text([round("off", "a", 3 * DAY)]), /尚未设置提醒/u);
  mutedIds = [];
});

test("today keeps one line for the next interview after its seven days", async (t) => {
  clock(t);
  const applications = [app("a"), app("b"), app("c", { status: "rejected" })];
  const detail = {
    statusEvents: [], notes: [], reminders: [],
    interviews: [round("soon", "a", DAY), round("refused", "c", 8 * DAY), round("far", "b", 12 * DAY), round("farther", "a", 20 * DAY, { roundNumber: 2 })],
  };
  const found = todayAgenda({ applications, detail: detail as never, jobs: [], days: { applied: 14, screening: 7, interviewing: 5 } as never, now: NOW });
  assert.deepEqual(found.interviews.map((item) => item.interview.id), ["soon"]);
  assert.equal(found.later?.interview.id, "far");
  for (const items of [found.interviews, []]) {
    const root = await mounted(t, "TodayInterviews", { items, later: found.later, muted: new Set(), busy: new Set(), now: NOW }, "today");
    const line = root.byClass("today-later");
    assert.equal(line.length, 1);
    assert.match(line[0]!.text, /更晚的面试.*12月29日.*b · BE/u);
  }
});

test("a card of the narrow columns reads a long company or role over two lines", () => {
  const css = readFileSync(new URL("../src/desktop/renderer/src/styles/tracker-cards.css", import.meta.url), "utf8");
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/gu)]
    .filter(([, selector]) => /\.tracker-card-heading[^,{]*(strong|> span)/u.test(selector!));
  assert.ok(rules.some(([, , body]) => /line-clamp:\s*2/u.test(body!)), "two lines");
  assert.ok(rules.every(([, , body]) => !/white-space:\s*nowrap/u.test(body!)), "never one cut line");
});
