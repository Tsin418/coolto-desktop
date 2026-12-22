import assert from "node:assert/strict";
import test from "node:test";

import { clearBrowserOnly, type ClearLocalIpcInput } from "../src/desktop/main/clear-local-data.js";

function setup(options: { running?: boolean; fails?: boolean } = {}) {
  const calls: string[] = [];
  const other = (name: string) => async () => { calls.push(name); };
  const input: ClearLocalIpcInput = {
    services: () => ({ agent: { isRunning: options.running ?? false } }) as never,
    getCurrentOwner: () => ({ ownerId: "user-1" }),
    scopeForOwner: (ownerId) => ({ ownerId, apiBaseUrl: "local://desktop", scopeDigest: "digest" }),
    clearBrowser: async (scope) => {
      calls.push(`browser:${scope?.ownerId}`);
      if (options.fails) throw new Error("locked");
    },
    quiesce: other("quiesce"), clearSync: other("sync"), clearRendererStorage: other("renderer"),
    clearCredentials: other("credentials"), closeWorkspace: other("workspace"),
    clearAccountDirectories: other("directories"),
    resetServices: other("reset"),
  };
  return { input, calls };
}

test("clearing browser data touches the browser of this user and nothing else", async () => {
  const { input, calls } = setup();
  assert.equal(await clearBrowserOnly(input), "cleared");
  assert.deepEqual(calls, ["browser:user-1"]);
});

test("a running agent keeps its browser", async () => {
  const { input, calls } = setup({ running: true });
  assert.equal(await clearBrowserOnly(input), "blocked");
  assert.deepEqual(calls, []);
});

test("a part that could not be cleared is reported", async () => {
  const { input } = setup({ fails: true });
  assert.equal(await clearBrowserOnly(input), "partial_failure");
});
