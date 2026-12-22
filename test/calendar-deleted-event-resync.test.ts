import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  CALENDAR_EVENT_MISSING,
  type CalendarAdapter,
} from "../src/calendar/calendar-adapter.js";
import type { CalendarAuthorizationStatus, CalendarLink } from "../src/calendar/calendar-types.js";
import { CalendarSyncService } from "../src/desktop/main/calendar/calendar-sync-service.js";

// The user deletes the interview in Calendar.app. The stored link still names the
// old event, so EventKit answers every update or cancel with "event missing".
function fixture() {
  const links = new Map<string, CalendarLink>();
  const interview = {
    id: "interview-1", applicationId: "app-1", roundNumber: 1,
    interviewType: "video", scheduledAt: "2026-12-20T02:00:00.000Z",
    timezone: "Asia/Shanghai", durationMinutes: 60,
    locationOrLink: "https://meet.example/x", status: "scheduled",
  };
  const live = new Map<string, string>();
  const state = {
    created: 0, failure: undefined as string | undefined,
    access: "full_access" as CalendarAuthorizationStatus,
  };
  const adapter: CalendarAdapter = {
    authorizationStatus: async () => state.access,
    requestAccess: async (level) => state.access = level,
    createEvent: async (draft) => {
      const id = `event-${++state.created}`;
      live.set(id, draft.startAt);
      return { eventIdentifier: id, calendarIdentifier: "cal" };
    },
    updateEvent: async (id, draft) => {
      if (state.failure) throw new Error(state.failure);
      if (!live.has(id)) throw new Error(CALENDAR_EVENT_MISSING);
      live.set(id, draft.startAt);
      return { eventIdentifier: id, calendarIdentifier: "cal" };
    },
    cancelEvent: async (id) => {
      if (state.failure) throw new Error(state.failure);
      if (!live.delete(id)) throw new Error(CALENDAR_EVENT_MISSING);
    },
    openSystemSettings: async () => undefined,
  };
  const service = new CalendarSyncService(
    adapter,
    {
      get: async (id) => links.get(id) ?? null,
      list: async () => [...links.values()],
      upsert: async (link) => { links.set(link.interviewId, link); },
      remove: async (id) => { links.delete(id); },
      clearAll: async () => { links.clear(); },
    },
    { getApplication: async () => ({ id: "app-1", companyName: "Acme", roleName: "Eng" }) } as never,
    { get: async () => interview } as never,
    { list: async () => [] } as never,
  );
  return { service, sync: () => service.syncInterview("app-1", "interview-1"), links, interview, live, state };
}

test("a rescheduled interview is added again after its Calendar event was deleted", async () => {
  const f = fixture();
  assert.equal((await f.sync()).outcome, "created");
  f.live.clear();
  f.interview.scheduledAt = "2026-12-21T02:00:00.000Z";

  const result = await f.sync();
  assert.equal(result.outcome, "created");
  assert.match(result.message, /已重新添加/u, "the user learns the old event was gone");
  assert.deepEqual([...f.live], [["event-2", "2026-12-21T02:00:00.000Z"]]);
  assert.equal(f.links.get("interview-1")?.eventIdentifier, "event-2");

  assert.equal((await f.sync()).outcome, "unchanged");
  f.interview.scheduledAt = "2026-12-22T02:00:00.000Z";
  assert.equal((await f.sync()).outcome, "updated", "later changes reach the new event");
  assert.equal(f.state.created, 2);
});

test("canceling an interview whose Calendar event is already gone finishes the cancellation", async () => {
  const f = fixture();
  await f.sync();
  f.live.clear();
  f.interview.status = "canceled";
  assert.equal((await f.sync()).outcome, "canceled");
  assert.equal(f.links.has("interview-1"), false);
  assert.equal((await f.sync()).outcome, "unchanged");
});

// The bridge keeps one EKEventStore. A store opened before full access was granted can
// miss events that exist, so "missing" proves nothing until the app has restarted.
test("right after full access is granted a missing event is neither duplicated nor forgotten", async () => {
  const f = fixture();
  f.state.access = "write_only";
  await f.sync();
  f.live.clear();
  f.interview.scheduledAt = "2026-12-21T02:00:00.000Z";
  assert.equal((await f.sync()).requiredAccess, "full_access");
  await f.service.requestAccess("full_access");
  const update = await f.sync();
  assert.equal(update.outcome, "blocked");
  assert.match(update.message, /重启 Coolto/u);
  f.interview.status = "canceled";
  assert.equal((await f.sync()).outcome, "blocked");
  assert.equal(f.state.created, 1);
  assert.equal(f.links.get("interview-1")?.eventIdentifier, "event-1");
});

test("any other EventKit failure still surfaces and never adds a second event", async () => {
  const f = fixture();
  await f.sync();
  f.state.failure = "日历为只读";
  f.interview.scheduledAt = "2026-12-21T02:00:00.000Z";
  await assert.rejects(f.sync(), /日历为只读/u);
  f.interview.status = "canceled";
  await assert.rejects(f.sync(), /日历为只读/u);
  assert.equal(f.state.created, 1);
  assert.equal(f.links.get("interview-1")?.eventIdentifier, "event-1");
});

test("the missing-event text matches what the native bridge returns for update and cancel", async () => {
  const bridge = await readFile(
    new URL("../native/coolto-core/src/calendar_bridge.m", import.meta.url), "utf8",
  );
  const returned = bridge.split(`if (!event) { result = CooltoError(@"${CALENDAR_EVENT_MISSING}"); return; }`);
  assert.equal(returned.length - 1, 2);
});
