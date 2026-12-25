/** Once, with the first interview: Coolto reminds only while it runs. */
import assert from "node:assert/strict";
import test from "node:test";

import { dismissReminderHint, interviewToHintAt } from "../src/desktop/renderer/src/tracker/reminder-hint.js";

const NOW = Date.parse("2026-12-25T02:00:00Z");
const round = (id: string, scheduledAt: string | null, status = "scheduled") =>
  ({ id, applicationId: "a", scheduledAt, status }) as never;
const storage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};

test("the hint names the next planned interview, and never comes back once answered", () => {
  const store = storage();
  const interviews = [round("over", "2026-12-20T02:00:00Z"), round("later", "2027-01-05T02:00:00Z"),
    round("next", "2026-12-28T06:00:00Z"), round("off", "2026-12-26T06:00:00Z", "canceled"), round("open", null)];
  assert.equal(interviewToHintAt(interviews, NOW, store)?.id, "next");
  assert.equal(interviewToHintAt([round("over", "2026-12-20T02:00:00Z")], NOW, store), undefined);
  dismissReminderHint(store);
  assert.equal(interviewToHintAt(interviews, NOW, store), undefined);
});
