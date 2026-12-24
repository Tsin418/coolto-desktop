import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";

async function fixture(run: (parts: {
  database: DatabaseSync; codec: SyncPayloadCodec; store: LocalEntityStore; decoded: () => number;
  write: (id: string, title: string, database?: DatabaseSync) => void; path: string;
}) => void): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "coolto-cache-"));
  const path = join(folder, "local.sqlite");
  const database = new DatabaseSync(path);
  try {
    initializeLocalSyncSchema(database);
    const codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
    let decodes = 0;
    const decode = codec.decode.bind(codec);
    codec.decode = <T,>(value: Uint8Array): T => { decodes += 1; return decode<T>(value); };
    let operation = 0;
    const write = (id: string, title: string, on: DatabaseSync = database) => {
      new LocalOutboxStore(on, codec).enqueue({ operationId: `op-${++operation}`, entityType: "job_description",
        entityId: id, action: "update", expectedVersion: 1, payload: { title, tags: ["a"] } });
    };
    run({ database, codec, store: new LocalEntityStore(database, codec), decoded: () => decodes, write, path });
  } finally {
    database.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

const titles = (store: LocalEntityStore) =>
  store.list("job_description").map((entity) => entity.payload.title).sort();

test("an unchanged list is not decrypted again, and a change decrypts only that record", () =>
  fixture(({ store, decoded, write }) => {
    write("a", "甲"); write("b", "乙"); write("c", "丙");
    assert.equal(titles(store).length, 3);
    assert.equal(decoded(), 3);
    titles(store); titles(store);
    assert.equal(decoded(), 3);
    write("b", "乙改");
    assert.ok(titles(store).includes("乙改"));
    assert.equal(decoded(), 4);
  }));

test("a single record of a list just read is not decrypted again, until something is written", () =>
  fixture(({ store, decoded, write }) => {
    write("a", "甲"); write("b", "乙");
    titles(store);
    assert.equal(store.get("job_description", "b")!.payload.title, "乙");
    assert.equal(decoded(), 2);
    write("b", "乙改");
    assert.equal(store.get("job_description", "b")!.payload.title, "乙改");
    assert.equal(store.get("job_description", "none"), undefined);
  }));

test("changing what was read does not change the next read", () => fixture(({ store, write }) => {
  write("a", "甲");
  const [first] = store.list("job_description");
  first!.payload.title = "changed";
  (first!.payload.tags as string[]).push("b");
  assert.deepEqual(store.list("job_description")[0]!.payload, { title: "甲", tags: ["a"] });
}));

test("a write by another connection is seen", () => fixture(({ store, write, path }) => {
  write("a", "甲");
  titles(store);
  const other = new DatabaseSync(path);
  try { write("b", "乙", other); } finally { other.close(); }
  assert.equal(titles(store).length, 2);
}));

test("rows read inside a transaction that is undone are not kept", () => fixture(({ database, codec, store, write }) => {
  write("a", "甲");
  database.exec("BEGIN");
  database.prepare("UPDATE sync_entities SET payload = ?").run(codec.encode({ title: "undone" }));
  assert.deepEqual(titles(store), ["undone"]);
  database.exec("ROLLBACK");
  assert.deepEqual(titles(store), ["甲"]);
}));

test("a record that stops being readable is reported, not served from memory", () => fixture(({ database, store, write }) => {
  write("a", "甲");
  titles(store);
  database.prepare("UPDATE sync_entities SET payload = ?").run(Buffer.from([1, 2, 3]));
  assert.equal(store.listReadable("job_description").entities.length, 0);
  assert.equal(store.listReadable("job_description").damaged.length, 1);
}));
