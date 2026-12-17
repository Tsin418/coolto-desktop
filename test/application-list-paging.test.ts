import assert from "node:assert/strict";
import test from "node:test";

import type {
  ApplicationListOptions,
  ApplicationRecord,
} from "../src/tracker/types.js";

const TOTAL = 1_234;
const calls: Array<ApplicationListOptions | undefined> = [];
const all = Array.from({ length: TOTAL }, (_, index) => record(index));

(globalThis as Record<string, unknown>).window = {
  coolto: {
    applications: {
      list: async (options?: ApplicationListOptions) => {
        calls.push(options);
        const start = options?.cursor ? Number(options.cursor) : 0;
        const limit = Math.min(options?.limit ?? 100, 500);
        const items = all.slice(start, start + limit);
        const end = start + items.length;
        return { items, nextCursor: end < all.length ? String(end) : null };
      },
      references: async () => ({ jds: [], resumes: [] }),
    },
  },
};

interface TrackerModule {
  useApplicationTracker(): {
    applications: { value: ApplicationRecord[] };
    selected: { value: ApplicationRecord | undefined };
    error: { value: string | undefined };
    load(): Promise<void>;
  };
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const trackerModule = "../src/desktop/renderer/src/tracker/use-application-tracker.js";
const { useApplicationTracker } = (await import(trackerModule)) as TrackerModule;

test("tracker load pages through every application instead of the first 100", async () => {
  const tracker = useApplicationTracker();
  tracker.selected.value = all[TOTAL - 1];
  await tracker.load();
  assert.equal(tracker.error.value, undefined);
  assert.equal(tracker.applications.value.length, TOTAL);
  assert.deepEqual(
    tracker.applications.value.map((item) => item.id),
    all.map((item) => item.id),
  );
  assert.equal(tracker.selected.value?.id, all[TOTAL - 1]!.id);
  assert.ok(calls.every((options) => options?.limit === 500));
  assert.deepEqual(calls.map((options) => options?.cursor), [undefined, "500", "1000"]);
});

function record(index: number): ApplicationRecord {
  const now = "2026-07-28T08:00:00.000Z";
  return {
    id: `app-${String(index).padStart(4, "0")}`,
    jdId: "jd-1",
    resumeId: "resume-1",
    companyName: `Co${index}`,
    roleName: "Engineer",
    jdTitleSnapshot: "JD",
    resumeTitleSnapshot: "Resume",
    resumeContentHashSnapshot: "a".repeat(64),
    deliveryMethod: "manual",
    targetUrl: null,
    appliedAt: now,
    status: "applied",
    pendingConfirmation: false,
    source: "manual",
    dedupeKey: null,
    companyBusiness: null,
    roleSummary: null,
    companyCulture: null,
    rejectionReason: null,
    entityVersion: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: "clean",
  };
}
