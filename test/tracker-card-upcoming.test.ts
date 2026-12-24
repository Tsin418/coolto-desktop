import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, reminderRecord, settle,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationCard"]);
(globalThis as any).window = { coolto: { tracker: { overview: async () => ({}) } } };

const MINUTE = 60_000;
const DAY = 1_440 * MINUTE;
const START = Date.parse("2026-12-17T04:00:00.000Z");
const at = (offset: number) => new Date(START + offset).toISOString();

async function card(t: TestContext, children: { interviews?: any[]; reminders?: any[] }) {
  const { defineComponent, h } = await import("vue");
  // Renderer modules use bundler resolution; a non-literal specifier keeps them out of
  // the Node tsc program while tsx still loads the real composable.
  const overviewModule = "../src/desktop/renderer/src/tracker/use-tracker-overview.js";
  const { useTrackerOverview } = await import(overviewModule);
  const Card = await loadComponent("ApplicationCard");
  const view = mountSfc(defineComponent({
    setup() {
      useTrackerOverview();
      return () => h(Card, {
        application: applicationRecord("app-a"), interviews: [], reminders: [], ...children,
      });
    },
  }));
  t.after(() => view.unmount());
  return () => view.root.byClass("tracker-card-schedule").map((node) => node.text.trim()).join();
}

test("the card's next interview and reminder are upcoming ones, not old ones", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: START });
  const schedule = await card(t, {
    interviews: [
      interviewRecord("iv-1", { roundNumber: 1, scheduledAt: at(-10 * DAY) }),
      interviewRecord("iv-2", { roundNumber: 2, scheduledAt: at(3 * DAY) }),
    ],
    reminders: [
      reminderRecord("r-1", { title: "Old follow-up", remindAt: at(-10 * DAY) }),
      reminderRecord("r-2", { title: "Thank-you note", remindAt: at(2 * DAY) }),
    ],
  });
  await settle();
  assert.match(schedule(), /第 2 轮/u);
  assert.match(schedule(), /Thank-you note/u);
  assert.doesNotMatch(schedule(), /第 1 轮|Old follow-up/u);
});

test("an interview under way is still the next one, and a board left open moves on", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: START });
  const schedule = await card(t, {
    interviews: [interviewRecord("iv-1", { scheduledAt: at(-30 * MINUTE), durationMinutes: 45 })],
    reminders: [reminderRecord("r-1", { title: "Leave now", remindAt: at(5 * MINUTE) })],
  });
  await settle();
  assert.match(schedule(), /第 1 轮/u);
  assert.match(schedule(), /Leave now/u);
  t.mock.timers.tick(20 * MINUTE);
  await settle();
  assert.equal(schedule(), "", "both are over");
});

test("a change that failed to save is not labelled as synced", async (t) => {
  const Card = await loadComponent("ApplicationCard");
  const view = mountSfc(Card, {
    application: applicationRecord("app-a", { syncStatus: "failed" }), interviews: [], reminders: [],
  });
  t.after(() => view.unmount());
  assert.equal(view.root.byClass("tracker-sync-state")[0]!.text.trim(), "写入失败");
});

// Beside its date a title had room for a few characters only.
test("a long reminder title has two lines on the card and the date goes below it", () => {
  const file = (path: string) => readFileSync(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");
  assert.match(file("components/ApplicationCard.vue"), /<Bell[^>]*\/><b>\{\{ nextReminder\.title \}\}<\/b><time>\{\{ dayTime/u);
  const css = file("styles/tracker-children.css");
  assert.match(css, /\.tracker-card-schedule svg \{ flex: none; \}/u);
  assert.match(css, /\.tracker-card-schedule b \{[^}]*min-width: 0;[^}]*-webkit-line-clamp: 2;/u);
  assert.match(css, /\.tracker-card-reminder time \{ grid-column: 2; \}/u);
});

test("a card without an application date says which thing is missing", async (t) => {
  const Card = await loadComponent("ApplicationCard");
  const view = mountSfc(Card, {
    application: applicationRecord("app-a", { appliedAt: null }), interviews: [], reminders: [],
  });
  t.after(() => view.unmount());
  assert.match(view.root.text, /投递时间未填/u);
});
