import assert from "node:assert/strict";
import test from "node:test";

import { deferred } from "./support/renderer-mount.js";

// The renderer reads window.coolto when desktop-api is first imported.
const responses = new Map<string, ReturnType<typeof deferred<any>>>();
const prepared: Array<{ applicationId: string }> = [];
function detailFor(applicationId: string) {
  return {
    statusEvents: [],
    interviews: [{ id: `iv-${applicationId}`, applicationId, roundNumber: 3 }],
    notes: [{ id: `note-${applicationId}`, applicationId }],
    reminders: [],
  };
}
(globalThis as any).window = {
  coolto: {
    tracker: {
      detail: (id: string) => {
        const pending = deferred<any>();
        responses.set(id, pending);
        return pending.promise;
      },
    },
    interviews: {
      prepareCreate: async (input: { applicationId: string }) => {
        prepared.push(input);
        return { id: "p", entityKind: "interview" };
      },
    },
  },
};

interface Ref<T> { value: T }
interface TrackerDetail {
  detail: Ref<{ interviews: Array<{ applicationId: string }>; notes: Array<{ id: string }> }>;
  loading: Ref<boolean>;
  error: Ref<string | undefined>;
  load(applicationId: string): Promise<void>;
  reviewInterview(id: string | undefined, value: unknown): Promise<void>;
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const detailModule = "../src/desktop/renderer/src/tracker/use-application-tracker-detail.js";
const { useApplicationTrackerDetail } = (await import(detailModule)) as {
  useApplicationTrackerDetail(): TrackerDetail;
};

test("a late detail of application A never shows under application B", async () => {
  const tracker = useApplicationTrackerDetail();
  const loadA = tracker.load("A");
  const loadB = tracker.load("B");
  responses.get("B")!.resolve(detailFor("B"));
  await loadB;
  responses.get("A")!.resolve(detailFor("A"));
  await loadA;

  assert.equal(tracker.loading.value, false);
  assert.deepEqual(tracker.detail.value.interviews.map((item) => item.applicationId), ["B"]);
  assert.deepEqual(tracker.detail.value.notes.map((item) => item.id), ["note-B"]);
});

test("a late failure of application A does not mark B as failed or stop its loading", async () => {
  const tracker = useApplicationTrackerDetail();
  const loadA = tracker.load("A");
  const loadB = tracker.load("B");
  responses.get("A")!.reject(new Error("db busy"));
  await loadA;
  assert.equal(tracker.error.value, undefined);
  assert.equal(tracker.loading.value, true);
  responses.get("B")!.resolve(detailFor("B"));
  await loadB;
  assert.equal(tracker.loading.value, false);
});

test("switching applications clears the previous schedule, even when the new one fails", async () => {
  const tracker = useApplicationTrackerDetail();
  const loadA = tracker.load("A");
  responses.get("A")!.resolve(detailFor("A"));
  await loadA;

  const loadB = tracker.load("B");
  assert.deepEqual(tracker.detail.value.interviews, [], "A's interviews stay editable under B while B loads");
  responses.get("B")!.reject(new Error("db busy"));
  await loadB;
  assert.ok(tracker.error.value);
  assert.deepEqual(tracker.detail.value.interviews, []);
});

test("new children are proposed for the application now on screen", async () => {
  const tracker = useApplicationTrackerDetail();
  const loadA = tracker.load("A");
  const loadB = tracker.load("B");
  responses.get("B")!.resolve(detailFor("B"));
  responses.get("A")!.resolve(detailFor("A"));
  await Promise.all([loadA, loadB]);
  await tracker.reviewInterview(undefined, { roundNumber: 1 });
  assert.equal(prepared.at(-1)?.applicationId, "B");
});
