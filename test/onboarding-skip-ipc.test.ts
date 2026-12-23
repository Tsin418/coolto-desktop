import assert from "node:assert/strict";
import test from "node:test";

import { registerOnboardingIpc } from
  "../src/desktop/main/onboarding/onboarding-ipc.js";

test("skip cleans the Browser demo before completing onboarding", async () => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const calls: string[] = [];
  registerOnboardingIpc({
    handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
      handlers.set(channel, handler);
    },
  } as never, async () => ({
    onboardingBrowser: {
      cleanup: async () => { calls.push("cleanup"); },
    },
    onboarding: {
      skip: async () => {
        calls.push("skip");
        return {
          status: { version: 1, state: "completed", step: "completed",
            conversationId: null, completedAt: "2026-09-08T00:00:00.000Z" },
          conversation: null,
        };
      },
    },
  } as never));

  const result = await handlers.get("onboarding:skip")?.({});
  assert.deepEqual(calls, ["cleanup", "skip"]);
  assert.equal((result as { status: { state: string } }).status.state, "completed");
});

// After a restore that was cut off on a new computer, the tour with its sample person covered the
// restored data and the notice that some of it was missing.
test("the tour does not start over an interrupted restore, but can be asked for afterwards", async () => {
  for (const interrupted of ["restore", null]) {
    const handlers = new Map<string, (...args: unknown[]) => Promise<{ state: string }>>();
    let state = "in_progress";
    registerOnboardingIpc({ handle: (channel: string, handler: never) => { handlers.set(channel, handler); } } as never,
      async () => ({ onboarding: {
        status: async () => ({ state }), skip: async () => { state = "completed"; }, restart: async () => { state = "in_progress"; },
      } } as never), async () => interrupted);
    assert.equal((await handlers.get("onboarding:status")!()).state, interrupted ? "completed" : "in_progress");
    await handlers.get("onboarding:restart")!();
    assert.equal((await handlers.get("onboarding:status")!()).state, "in_progress");
  }
});
