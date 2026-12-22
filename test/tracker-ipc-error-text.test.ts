import assert from "node:assert/strict";
import test from "node:test";

// Electron wraps what an IPC handler throws as "Error invoking remote method '…': Error: …".
const rejecting = (channel: string, message: string) => async () => {
  throw new Error(`Error invoking remote method '${channel}': Error: ${message}`);
};
(globalThis as any).window = {
  localStorage: { getItem: () => "en-US", setItem: () => undefined },
  document: { documentElement: { lang: "" } },
  coolto: {
    applications: {
      list: rejecting("applications:list", "日期时间无效"),
      references: async () => ({ jds: [], resumes: [] }),
      prepareDelete: rejecting("applications:prepare-delete", "这条投递已不存在"),
    },
    tracker: {
      detail: rejecting("tracker:detail", "日期时间无效"),
      overview: rejecting("tracker:overview", "日期时间无效"),
      prepareRecovery: rejecting("tracker:prepare-recovery", "日期时间无效"),
    },
    interviews: { prepareCreate: rejecting("interviews:prepare-create", "第 1 轮面试已存在") },
  },
};

// Renderer modules use bundler resolution; a non-literal specifier keeps them out of the
// Node tsc program while tsx still loads the real composables.
const load = (name: string) => import(`../src/desktop/renderer/src/tracker/${name}.js`) as Promise<any>;

test("the tracker shows the reason in the user's language, not Electron's IPC wrapper", async () => {
  const tracker = (await load("use-application-tracker")).useApplicationTracker();
  await tracker.load();
  assert.equal(tracker.error.value, "Invalid date and time");
  await assert.rejects(tracker.remove({ id: "402" }));
  assert.equal(tracker.error.value, "This application no longer exists");

  const detail = (await load("use-application-tracker-detail")).useApplicationTrackerDetail();
  await detail.load("app-a");
  assert.equal(detail.error.value, "Invalid date and time");
  await detail.reviewInterview(undefined, { roundNumber: 1 });
  assert.equal(detail.error.value, "Interview round 1 already exists");

  const recovery = (await load("use-tracker-sync-recovery")).useTrackerSyncRecovery(async () => undefined);
  await recovery.prepare({ entityType: "reminder", entityId: "r-1" }, "accept_server");
  assert.equal(recovery.error.value, "Invalid date and time");
});

test("the schedule overview shows the reason the same way", async () => {
  const { mountComposable } = await import("./support/renderer-mount.js");
  const { useTrackerOverview } = await load("use-tracker-overview");
  const { result, unmount } = mountComposable<any>(() => useTrackerOverview());
  await result.load();
  assert.equal(result.error.value, "Invalid date and time");
  unmount();
});
