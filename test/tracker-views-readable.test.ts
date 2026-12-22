import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, reminderRecord, settle,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationTrackerView", "ApplicationCalendarView", "TrackerFilterBar",
  "ApplicationStatusMenu", "InterviewCalendarMenu"]);

const applications = [
  applicationRecord("app-a", { companyName: "星河科技", appliedAt: "2026-12-01T04:00:00.000Z" }),
  applicationRecord("app-b", { companyName: "远山网络", appliedAt: "2026-12-01T04:00:00.000Z" }),
];
const empty = { statusEvents: [], interviews: [], notes: [], reminders: [] };
(globalThis as any).window = { coolto: {
  auth: { onSyncCompleted: () => () => undefined },
  applications: {
    list: async () => ({ items: applications, nextCursor: null }),
    references: async () => ({ jds: [], resumes: [], files: [] }),
  },
  tracker: { overview: async () => empty, detail: async () => empty,
    syncIssues: async () => [], retryPending: async () => undefined },
} };

async function tracker(t: TestContext) {
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), {});
  t.after(() => view.unmount());
  await settle();
  const search = async (text: string) => {
    view.root.byTag("input")[0]!.props["onUpdate:modelValue"](text);
    await settle();
  };
  return { view, search };
}

test("a search without a match says so and offers a way back", async (t) => {
  const { view, search } = await tracker(t);
  assert.doesNotMatch(view.root.text, /没有找到/u);
  await search("不存在的");
  assert.match(view.root.text, /没有找到“不存在的”/u);
  view.root.byTag("button").find((node) => node.text === "清除搜索")!.props.onClick();
  await settle();
  assert.doesNotMatch(view.root.text, /没有找到/u);
});

test("a search with a match is not commented on", async (t) => {
  const { view, search } = await tracker(t);
  await search("远山");
  assert.doesNotMatch(view.root.text, /没有找到/u);
});

test("interviews of two companies on one day can be told apart in the calendar", async (t) => {
  const at = "2026-12-23T04:00:00.000Z";
  const view = mountSfc(await loadComponent("ApplicationCalendarView"), {
    applications,
    interviews: [interviewRecord("i-1", { applicationId: "app-a", scheduledAt: at }),
      interviewRecord("i-2", { applicationId: "app-b", scheduledAt: at })],
    reminders: [reminderRecord("r-1", { applicationId: "app-b", title: "准备作品集", remindAt: at })],
  });
  t.after(() => view.unmount());
  const [first, second, reminder] = view.root.byClass("calendar-child-event");
  assert.match(first!.text, /星河科技/u);
  assert.match(second!.text, /远山网络/u);
  assert.match(String(first!.props.title), /星河科技 · .*第 1 轮/u, "the full text is there when the cell is narrow");
  assert.match(String(reminder!.props.title), /准备作品集 · 远山网络/u);
});

test("the interviews of a day are listed in the order they take place", async (t) => {
  const at = (hour: number) => `2026-12-23T0${hour}:00:00.000Z`;
  const view = mountSfc(await loadComponent("ApplicationCalendarView"), {
    applications, reminders: [], interviews: [5, 2, 4].map((hour) =>
      interviewRecord(`i-${hour}`, { applicationId: "app-a", roundNumber: hour, scheduledAt: at(hour) })),
  });
  t.after(() => view.unmount());
  assert.deepEqual(view.root.byClass("calendar-child-event").map((node) => /第 (\d)/u.exec(node.text)?.[1]),
    ["2", "4", "5"]);
});

for (const [name, props] of [
  ["ApplicationStatusMenu", { status: "applied" }], ["InterviewCalendarMenu", { file: true }],
] as const) {
  test(`${name}: the opened menu is scrolled into view and closes on a click elsewhere`, async (t) => {
    const clicks = new Set<(event: unknown) => void>();
    const page = (globalThis as any).window;
    const { addEventListener, removeEventListener } = page;
    page.addEventListener = (type: string, listener: never) => { if (type === "click") clicks.add(listener); };
    page.removeEventListener = (_type: string, listener: never) => { clicks.delete(listener); };
    t.after(() => Object.assign(page, { addEventListener, removeEventListener }));
    const view = mountSfc(await loadComponent(name), props);
    const click = async (target: unknown) => {
      for (const listener of clicks) listener({ target });
      await settle();
    };
    const popover = () => view.root.byClass("popover")[0];
    view.root.byTag("button")[0]!.props.onClick();
    await settle();
    assert.equal(popover()?.scrolled, 1, "the last card of a full column opens it below the edge");
    await click(popover());
    assert.ok(popover(), "a click inside keeps it open");
    await click({});
    assert.equal(popover(), undefined);
    view.unmount();
    assert.equal(clicks.size, 0);
  });
}

test("a busy day grows instead of hiding events behind an invisible scrollbar", async () => {
  const css = await readFile(new URL(
    "../src/desktop/renderer/src/styles/tracker-views.css", import.meta.url), "utf8");
  assert.match(css, /\.calendar-days \{[^}]*repeat\(6, minmax\(max-content, auto\)\)/u);
  const day = /\n\.calendar-day \{[^}]*\}/u.exec(css)?.[0] ?? "";
  assert.match(day, /min-height: 78px/u);
  assert.doesNotMatch(day, /overflow/u, "a clipped cell does not ask for the height of its events");
  const events = /\n\.calendar-events \{\r?\n  min-height[^}]*\}/u.exec(css)?.[0] ?? "";
  assert.doesNotMatch(events, /overflow/u);
});
