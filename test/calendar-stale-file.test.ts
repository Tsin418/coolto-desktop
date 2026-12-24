import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`../src/desktop/shared/${specifier.slice("@desktop/".length)}.ts`, import.meta.url).href : specifier, context),
});
const kept = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); },
};
// A computed path: the Node type check does not know the renderer's aliases.
const memory = await import(new URL("../src/desktop/renderer/src/tracker/calendar-export.ts", import.meta.url).href);
const days = (count: number) => new Date(Date.now() + count * 86_400_000).toISOString();
const interview = { id: "i", scheduledAt: days(10), durationMinutes: 60, locationOrLink: "线上", status: "scheduled" };

test("a calendar file is out of date once the time or place changed, or the interview is off", () => {
  assert.equal(memory.staleCalendarFile(interview), undefined, "nothing was exported");
  memory.rememberCalendarFile(interview);
  assert.equal(memory.staleCalendarFile(interview), undefined);
  assert.equal(memory.staleCalendarFile({ ...interview, scheduledAt: days(11) }), "moved");
  assert.equal(memory.staleCalendarFile({ ...interview, scheduledAt: interview.scheduledAt.replace("Z", "+00:00") }), undefined,
    "the same instant written another way");
  assert.equal(memory.staleCalendarFile({ ...interview, scheduledAt: days(-1) }), undefined, "it is over");
  assert.equal(memory.staleCalendarFile({ ...interview, locationOrLink: "张江" }), "moved");
  assert.equal(memory.staleCalendarFile({ ...interview, status: "canceled" }), "canceled");
  assert.equal(memory.staleCalendarFile({ ...interview, status: "completed" }), undefined);
  memory.forgetCalendarFile("i");
  assert.equal(memory.staleCalendarFile({ ...interview, status: "canceled" }), undefined);
});
