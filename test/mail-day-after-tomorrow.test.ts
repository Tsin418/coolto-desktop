import assert from "node:assert/strict";
import test from "node:test";

import { checkMailTime } from "../src/inbox-signals/mail-time-check.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const HERE = "Asia/Shanghai";
/** What the host answers to the right time; no header lines, so only the words themselves are read. */
const problem = (sent: string, quote: string, wall: string): string | null => checkMailTime({
  source: `Hello Wei, ${quote}. Best, Dana`, quote, instant: resolveInstant(wall, HERE), day: wall.slice(0, 10), timezone: HERE,
  deviceZone: HERE, now: Date.parse(`${sent}T04:00:00Z`), kind: "event",
}).problem;

test("“the day after tomorrow” is not tomorrow", () => {
  // Written on Tuesday 22 December 2026.
  assert.equal(problem("2026-12-22", "are you free the day after tomorrow at 9:30 AM", "2026-12-24T09:30"), null);
});

test("a weekday of next week is not the same weekday of this week", () => {
  // Written on Monday 21 December 2026: Thursday of next week is 31 December, not 24 December.
  for (const words of ["next week on Thursday at 2pm", "Thursday next week at 2pm", "下周周四下午2点", "下周的周四下午2点"]) {
    assert.equal(problem("2026-12-21", words, "2026-12-31T14:00"), null, words);
  }
});
