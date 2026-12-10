import assert from "node:assert/strict";
import test from "node:test";

import { SyncRuntimeCore, type SyncRuntimeStore } from "../src/desktop/main/sync/sync-runtime-core.js";

// Windows cannot delete an open SQLite file. If a clear ran while the store was still
// opening, the store opened afterwards and the later folder removal deleted the key file
// beside the database but not the database itself, leaving rows nothing can decrypt.
test("clearing local sync while the store is still opening closes and removes that store", async () => {
  const events: string[] = [];
  const store: SyncRuntimeStore = {
    close: () => { events.push("close"); },
    removeLocalDirectory: async () => { events.push("remove"); },
    recordFailure: () => undefined,
  };
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  const core = new SyncRuntimeCore({
    openStore: async () => { await opened; events.push("open"); return store; },
    createWorker: () => { throw new Error("network is off in this test"); },
  });

  const starting = core.start("local://desktop", "owner", "device", {} as never, false);
  await new Promise((resolve) => setImmediate(resolve));
  const destroying = core.destroyLocal();
  open();
  await Promise.all([starting, destroying]);

  assert.deepEqual(events, ["open", "close", "remove"]);
  assert.equal(core.isStarted, false);
});

test("a failed start does not block a later clear", async () => {
  const core = new SyncRuntimeCore({
    openStore: async () => { throw new Error("database is locked"); },
    createWorker: () => { throw new Error("unused"); },
  });
  await assert.rejects(core.start("local://desktop", "owner", "device", {} as never, false), /locked/u);
  await core.destroyLocal();
  assert.equal(core.isStarted, false);
});
