import assert from "node:assert/strict";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import type { Reminder } from "../src/tracker/child-types.js";
import {
  ReminderSchedulerCore,
  type ReminderNotificationPort,
} from "../src/desktop/main/tracker/reminder-scheduler-core.js";

// Electron removes a garbage-collected notification from macOS Notification
// Center and loses its click events on Windows; the scheduler must hold it.
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;

const NOW = new Date("2026-07-29T16:00:00.000Z");

async function collect(): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    gc();
  }
}

function reminder(id: string): Reminder {
  const remindAt = "2026-07-29T15:59:30.000Z";
  return {
    id, applicationId: "application", interviewRoundId: null, title: `Follow up ${id}`,
    remindAt, status: "scheduled", deliveredAt: null, entityVersion: 1,
    createdAt: remindAt, updatedAt: remindAt, deletedAt: null, syncStatus: "clean",
  };
}

type FakePort = ReminderNotificationPort & { fire(event: string): void };

/** Fires through the weak reference so the test itself never pins a notification. */
function fire(ref: WeakRef<FakePort>, event: string): void {
  ref.deref()?.fire(event);
}

/** A fake whose only strong references are the ones the scheduler keeps. */
function scheduler(reminders: Reminder[]) {
  const refs: Array<WeakRef<FakePort>> = [];
  const receipts = new Set<string>();
  const core = new ReminderSchedulerCore(
    { list: async () => reminders, markDelivered: async (id) => ({ ...reminders[0]!, id }) },
    {
      getEntity: () => ({ operation: "upsert" }),
      hasReminderDelivery: (id, remindAt) => receipts.has(`${id}\0${remindAt}`),
      recordReminderDelivery: (id, remindAt) => { receipts.add(`${id}\0${remindAt}`); },
    },
    { isMinimized: () => false, restore: () => undefined, show: () => undefined, focus: () => undefined },
    () => {
      const listeners = new Map<string, () => void>();
      const port = {
        once(event: string, listener: () => void) { listeners.set(event, listener); return port; },
        show() { listeners.get("show")?.(); },
        fire(event: string) { listeners.get(event)?.(); },
      } as FakePort;
      refs.push(new WeakRef(port));
      return port;
    },
    () => NOW,
  );
  return { core, refs };
}

test("a shown reminder notification stays alive, even after its toast closes", async () => {
  const { core, refs } = scheduler([reminder("r-1")]);
  await core.scan();
  assert.equal(refs.length, 1);
  await collect();
  assert.ok(refs[0]!.deref(), "the scheduler must keep the shown notification alive");
  // Windows emits "close" on toast timeout; the toast is still clickable in Action Center.
  fire(refs[0]!, "close");
  await collect();
  assert.ok(refs[0]!.deref());
});

test("only the 50 most recent unclicked notifications are kept", async () => {
  const many = Array.from({ length: 52 }, (_, index) => reminder(`r-${index}`));
  const { core, refs } = scheduler(many);
  await core.scan();
  assert.equal(refs.length, 52);
  await collect();
  assert.equal(refs.filter((ref) => ref.deref()).length, 50);
  assert.equal(refs[0]!.deref(), undefined);
  assert.ok(refs[51]!.deref());
});

test("a clicked notification is released, and dispose releases the rest", async () => {
  const { core, refs } = scheduler([reminder("r-1"), reminder("r-2")]);
  await core.scan();
  fire(refs[0]!, "click");
  await collect();
  assert.equal(refs[0]!.deref(), undefined);
  assert.ok(refs[1]!.deref());
  core.dispose();
  await collect();
  assert.equal(refs[1]!.deref(), undefined);
});
