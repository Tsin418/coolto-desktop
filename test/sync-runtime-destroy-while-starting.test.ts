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

function numberedStores(events: string[], gateFirst: Promise<void>) {
  let opened = 0;
  return new SyncRuntimeCore({
    openStore: async () => {
      const id = ++opened;
      if (id === 1) await gateFirst;
      events.push(`open${id}`);
      return {
        close: () => { events.push(`close${id}`); },
        removeLocalDirectory: async () => { events.push(`remove${id}`); },
        recordFailure: () => undefined,
      };
    },
    createWorker: () => { throw new Error("network is off in this test"); },
  });
}

test("a start requested while the clear waits is also closed and removed", async () => {
  const events: string[] = [];
  let open!: () => void;
  const core = numberedStores(events, new Promise<void>((resolve) => { open = resolve; }));
  const first = core.start("local://desktop", "owner", "device", {} as never, false);
  await new Promise((resolve) => setImmediate(resolve));
  const destroying = core.destroyLocal();
  const second = core.start("local://desktop", "owner", "device", {} as never, false);
  open();
  await Promise.all([first, destroying, second]);
  assert.deepEqual(events, ["open1", "close1", "open2", "close2", "remove2"]);
  assert.equal(core.isStarted, false);
});

test("overlapping starts close the earlier store instead of leaking it", async () => {
  const events: string[] = [];
  let open!: () => void;
  const core = numberedStores(events, new Promise<void>((resolve) => { open = resolve; }));
  const first = core.start("local://desktop", "owner", "device", {} as never, false);
  const second = core.start("local://desktop", "owner", "device", {} as never, false);
  open();
  await Promise.all([first, second]);
  assert.deepEqual(events, ["open1", "close1", "open2"]);
  await core.stop();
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
