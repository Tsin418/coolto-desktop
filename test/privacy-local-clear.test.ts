import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createLocalClearOperations,
  type ClearLocalIpcInput,
} from "../src/desktop/main/clear-local-data.js";
import { executeLocalClear } from "../src/desktop/main/privacy/local-clear-service.js";

function operations(overrides: Partial<Parameters<typeof executeLocalClear>[0]> = {}) {
  const calls: string[] = [];
  return {
    calls,
    operations: {
      agentRunning: false,
      quiesce: async () => undefined,
      clearSync: async () => { calls.push("sync"); },
      clearBusiness: async () => { calls.push("business"); },
      clearBrowser: async () => { calls.push("browser"); },
      clearRendererStorage: async () => { calls.push("renderer"); },
      clearCredentials: async () => { calls.push("credentials"); },
      closeWorkspace: async () => { calls.push("workspace"); },
      ...overrides,
    },
  };
}

test("local clear stops at an active agent", async () => {
  const fixture = operations({ agentRunning: true });
  const result = await executeLocalClear(fixture.operations);
  assert.equal(result.status, "blocked");
  assert.deepEqual(fixture.calls, []);
});

test("local clear is ordered and reports retryable scope failures", async () => {
  let failOnce = true;
  const fixture = operations({
    clearBrowser: async () => {
      fixture.calls.push("browser");
      if (failOnce) {
        failOnce = false;
        throw new Error("locked");
      }
    },
  });
  const first = await executeLocalClear(fixture.operations);
  assert.equal(first.status, "partial_failure");
  assert.deepEqual(first.failed, [{ scope: "browser", code: "local_clear_failed" }]);
  assert.deepEqual(fixture.calls, ["sync", "business", "browser", "renderer", "credentials"]);

  const second = await executeLocalClear(fixture.operations);
  assert.equal(second.status, "cleared");
  assert.deepEqual(second.failed, []);
  assert.equal(fixture.calls.at(-1), "workspace", "the workspace closes only after everything else went");
});
test("local clear quiesces schedulers before deleting scopes", async () => {
  const fixture = operations({
    quiesce: async () => { fixture.calls.push("quiesce"); },
  });
  await executeLocalClear(fixture.operations);
  assert.equal(fixture.calls[0], "quiesce");
});
test("privacy host wires owner-scoped cleanup without invoking it during setup", async () => {
  const source = await readFile(new URL(
    "../src/desktop/main/privacy/privacy-host.ts",
    import.meta.url,
  ), "utf8");
  assert.match(source, /import \{ clearAccountLocalDirectories \} from "\.\/local-account-cleanup\.js";/u);
  assert.match(source, /clearAccountDirectories: \(ownerId\) => clearAccountLocalDirectories/u);
  const cleanup = await readFile(new URL(
    "../src/desktop/main/privacy/local-account-cleanup.ts",
    import.meta.url,
  ), "utf8");
  assert.match(cleanup, /"calendar-links"/u);
});
test("offline local clear still purges the current owner without UserServices", async () => {
  const calls: string[] = [];
  const input: ClearLocalIpcInput = {
    services: () => undefined,
    quiesce: async () => undefined,
    clearSync: async () => undefined,
    clearBrowser: async () => undefined,
    clearRendererStorage: async () => undefined,
    clearCredentials: async () => undefined,
    closeWorkspace: async () => undefined,
    clearAccountDirectories: async (ownerId) => { calls.push(`dirs:${ownerId}`); },
  };
  const local = createLocalClearOperations(input, "owner-a");
  await local.clearBusiness();
  assert.deepEqual(calls, ["dirs:owner-a"]);
});
