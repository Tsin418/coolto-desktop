import assert from "node:assert/strict";
import test from "node:test";

import { CALENDAR_EVENT_MISSING, type CalendarAdapter } from "../src/calendar/calendar-adapter.js";
import type { CalendarAuthorizationStatus, CalendarLink } from "../src/calendar/calendar-types.js";
import { CalendarEventRelease } from "../src/desktop/main/calendar/calendar-event-release.js";

const link = (interviewId: string, applicationId = "app-1"): CalendarLink => ({
  applicationId, interviewId, eventIdentifier: `event-${interviewId}`, calendarIdentifier: "cal",
  eventFingerprint: "a".repeat(64), createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
});

function fixture(access: CalendarAuthorizationStatus = "full_access", grants = true) {
  const links = new Map([link("round-1"), link("round-2"), link("other", "app-2")].map((item) => [item.interviewId, item]));
  const live = new Set(["round-1", "round-2", "other"]);
  const events = new Set(["event-round-1", "event-round-2", "event-other"]);
  const state = { access, asked: 0, failure: "" };
  const adapter = {
    authorizationStatus: async () => state.access,
    requestAccess: async () => { state.asked += 1; if (grants) state.access = "full_access"; return state.access; },
    cancelEvent: async (id: string) => {
      if (state.failure) throw new Error(state.failure);
      if (!events.delete(id)) throw new Error(CALENDAR_EVENT_MISSING);
    },
  } as unknown as CalendarAdapter;
  const release = new CalendarEventRelease(adapter, {
    get: async (id) => links.get(id) ?? null, list: async () => [...links.values()],
    upsert: async (value) => { links.set(value.interviewId, value); },
    remove: async (id) => { links.delete(id); }, clearAll: async () => { links.clear(); },
  }, (id) => live.has(id));
  return { release, links, live, events, state };
}

// Deleting an interview used to leave its event in the calendar and a link to nothing.
test("the event of a deleted interview is removed with its link; the others stay", async () => {
  const f = fixture();
  assert.deepEqual(await f.release.linkedInterviews("app-1"), ["round-1", "round-2"]);
  f.links.set("round-2", { ...link("round-2"), updatedAt: "2026-12-03T08:00:00.000Z" });
  assert.deepEqual(await f.release.linkedInterviews("app-1", "2026-12-02T00:00:00.000Z"), ["round-2"]);
  f.live.delete("round-1");
  assert.deepEqual(await f.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 1, kept: 0 });
  assert.deepEqual([...f.links.keys()], ["round-2", "other"]);
  assert.deepEqual([...f.events], ["event-round-2", "event-other"]);
  assert.equal(f.state.asked, 0);
});

test("deleting an application releases every one of its interviews and no one else's", async () => {
  const f = fixture();
  f.live.delete("round-1"); f.live.delete("round-2");
  assert.deepEqual(await f.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 2, kept: 0 });
  assert.deepEqual([...f.links.keys()], ["other"]);
  assert.deepEqual([...f.events], ["event-other"]);
});

test("choosing to keep the event drops only the link", async () => {
  const f = fixture();
  f.live.delete("round-1");
  assert.deepEqual(await f.release.releaseDeleted({ applicationId: "app-1", removeEvents: false }), { removed: 0, kept: 1 });
  assert.equal(f.links.has("round-1"), false);
  assert.equal(f.events.has("event-round-1"), true);
});

test("an interview that still exists is never touched, whatever the window asks", async () => {
  const f = fixture();
  assert.deepEqual(await f.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 0, kept: 0 });
  assert.equal(f.links.size, 3);
  assert.equal(f.events.size, 3);
});

test("full access is asked for once; when refused the user is told what stays", async () => {
  const granted = fixture("write_only");
  granted.live.clear();
  assert.deepEqual(await granted.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 2, kept: 0 });
  assert.equal(granted.state.asked, 1);

  const refused = fixture("write_only", false);
  refused.live.clear();
  assert.deepEqual(await refused.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 0, kept: 2 });
  assert.deepEqual([...refused.links.keys()], ["other"], "no link is left to an interview that is gone");

  const denied = fixture("denied");
  denied.live.clear();
  assert.deepEqual(await denied.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 0, kept: 2 });
  assert.equal(denied.state.asked, 0, "macOS shows no prompt after a refusal");
});

test("an event the user already deleted counts as removed; a failure is reported as kept", async () => {
  const gone = fixture();
  gone.events.clear(); gone.live.delete("round-1");
  assert.deepEqual(await gone.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 1, kept: 0 });

  const failing = fixture();
  failing.state.failure = "日历为只读"; failing.live.delete("round-1");
  assert.deepEqual(await failing.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 0, kept: 1 });
  assert.equal(failing.links.has("round-1"), false);
});

test("a start of the app drops links left by a delete that was interrupted", async () => {
  const f = fixture();
  f.live.delete("round-2");
  await f.release.dropStaleLinks();
  assert.deepEqual([...f.links.keys()], ["round-1", "other"]);
  assert.equal(f.events.size, 3);
});

// EventKit may not show existing events until its store is renewed after a grant.
test("an event that cannot be found right after access was granted is reported as still there", async () => {
  const f = fixture("write_only");
  f.events.clear(); f.live.delete("round-1");
  assert.deepEqual(await f.release.releaseDeleted({ applicationId: "app-1", removeEvents: true }), { removed: 0, kept: 1 });
  assert.equal(f.links.has("round-1"), false);
});
