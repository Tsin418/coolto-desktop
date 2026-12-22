import assert from "node:assert/strict";
import test from "node:test";

import { LocalStoreSession } from "../src/desktop/main/sync/local-store-session.js";

// Windows cannot delete an open SQLite file. If a clear ran while the store was still
// opening, the store opened afterwards and the later folder removal deleted the key file
// beside the database but not the database itself, leaving rows nothing can decrypt.
test("clearing local data while the store is still opening closes and removes that store", async () => {
  const events: string[] = [];
  let open!: () => void;
  const session = numberedStores(events, new Promise<void>((resolve) => { open = resolve; }));
  const opening = session.open("owner");
  await new Promise((resolve) => setImmediate(resolve));
  const destroying = session.destroy();
  open();
  await Promise.all([opening, destroying]);

  assert.deepEqual(events, ["open1", "close1", "remove1"]);
  assert.equal(session.isOpen, false);
});

function numberedStores(events: string[], gateFirst: Promise<void>) {
  let opened = 0;
  return new LocalStoreSession(async () => {
    const id = ++opened;
    if (id === 1) await gateFirst;
    events.push(`open${id}`);
    return {
      close: () => { events.push(`close${id}`); },
      removeLocalDirectory: async () => { events.push(`remove${id}`); },
    };
  });
}

test("an open requested while the clear waits is also closed and removed", async () => {
  const events: string[] = [];
  let open!: () => void;
  const session = numberedStores(events, new Promise<void>((resolve) => { open = resolve; }));
  const first = session.open("owner");
  await new Promise((resolve) => setImmediate(resolve));
  const destroying = session.destroy();
  const second = session.open("owner");
  open();
  await Promise.all([first, destroying, second]);
  assert.deepEqual(events, ["open1", "close1", "open2", "close2", "remove2"]);
  assert.equal(session.isOpen, false);
});

test("overlapping opens close the earlier store instead of leaking it", async () => {
  const events: string[] = [];
  let open!: () => void;
  const session = numberedStores(events, new Promise<void>((resolve) => { open = resolve; }));
  const first = session.open("owner");
  const second = session.open("owner");
  open();
  await Promise.all([first, second]);
  assert.deepEqual(events, ["open1", "close1", "open2"]);
  session.close();
});

test("a failed open does not block a later clear", async () => {
  const session = new LocalStoreSession(async () => { throw new Error("database is locked"); });
  await assert.rejects(session.open("owner"), /locked/u);
  await session.destroy();
  assert.equal(session.isOpen, false);
  assert.throws(() => session.requireStore());
});

test("the store is closed and forgotten before its folder goes; a locked folder can be removed later", async () => {
  let attempts = 0;
  const events: string[] = [];
  const session = new LocalStoreSession(async () => ({
    close: () => { events.push("close"); },
    removeLocalDirectory: async () => {
      attempts += 1;
      events.push(session.isOpen ? "still open" : "forgotten");
      if (attempts === 1) throw new Error("directory locked");
      events.push("remove");
    },
  }));
  await session.open("owner");
  await assert.rejects(session.destroy(), /directory locked/u);
  await session.destroy();
  assert.equal(attempts, 2);
  assert.deepEqual(events, ["close", "forgotten", "forgotten", "remove"]);
  assert.equal(session.isOpen, false);
});
