import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";

const T0 = "2026-01-01T00:00:00.000Z";
const LATER = "2026-01-01T00:10:00.000Z";

function outbox(): LocalOutboxStore {
  const database = new DatabaseSync(":memory:");
  initializeLocalSyncSchema(database);
  return new LocalOutboxStore(database, new SyncPayloadCodec(Buffer.alloc(32, 7)));
}

function change(operationId: string, entityId: string, fields: Partial<EnqueueMutation> = {}): EnqueueMutation {
  return { operationId, entityType: "experience", entityId, action: "update",
    expectedVersion: 1, payload: { operationId }, createdAt: T0, ...fields };
}

const ready = (store: LocalOutboxStore, now: string, limit = 100) =>
  store.listReady(now, limit).map((operation) => operation.operationId);

test("an edit never overtakes an earlier change of the same entity that waits for its retry", () => {
  const store = outbox();
  store.enqueue(change("create", "exp-1", { action: "create", expectedVersion: null }));
  store.applyResult({ operationId: "create", entityId: "exp-1", status: "retryable_error",
    appliedVersion: null, errorCode: "sync_network_error" }, LATER);
  store.enqueue(change("update", "exp-1"));
  store.enqueue(change("other", "exp-2"));
  assert.deepEqual(ready(store, "2026-01-01T00:01:00.000Z"), ["other"]);
  // Its turn comes back when the retry is due.
  assert.deepEqual(ready(store, LATER), ["create", "other"]);
  store.applyResult({ operationId: "create", entityId: "exp-1", status: "applied", appliedVersion: 1 }, LATER);
  assert.deepEqual(ready(store, LATER), ["update", "other"]);
});

test("a batch written with one timestamp keeps the order it was written in", () => {
  const store = outbox();
  store.enqueueMany([
    change("f-note", "note-1", { entityType: "application_note", action: "delete" }),
    change("0-application", "application-1", { entityType: "application", action: "delete" }),
  ]);
  assert.deepEqual(ready(store, LATER), ["f-note", "0-application"]);
});

test("a clock that was set back does not reorder two edits", () => {
  const store = outbox();
  store.enqueue(change("first", "exp-1", { createdAt: LATER }));
  store.enqueue(change("second", "exp-1", { createdAt: T0 }));
  assert.deepEqual(ready(store, LATER), ["first"]);
});

test("many edits of one entity do not use up the whole page", () => {
  const store = outbox();
  for (let index = 0; index < 5; index += 1) store.enqueue(change(`edit-${index}`, "exp-1"));
  store.enqueue(change("other", "exp-2"));
  assert.deepEqual(ready(store, LATER, 2), ["edit-0", "other"]);
});
