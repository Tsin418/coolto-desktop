import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { SyncRecoveryStore } from "../src/desktop/main/sync/sync-recovery-store.js";
import { markAccepted, markRefused } from "./support/blocked-record.js";

function stores() {
  const database = new DatabaseSync(":memory:");
  initializeLocalSyncSchema(database);
  const codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
  return {
    database,
    codec,
    entities: new LocalEntityStore(database, codec),
    outbox: new LocalOutboxStore(database, codec),
    recovery: new SyncRecoveryStore(database, codec),
  };
}

/** The record as it was after a server had it. */
function accepted(state: ReturnType<typeof stores>, id: string) {
  state.outbox.enqueue({
    operationId: `op-create-${id}`, entityType: "experience", entityId: id,
    action: "create", expectedVersion: null, payload: projection(id, "server"),
  });
  markAccepted(state.database, state.codec, `op-create-${id}`, 1, projection(id, "server"));
}

function projection(id: string, title: string) {
  return {
    id,
    category: "work",
    title,
    organization: null,
    role: null,
    location: null,
    startDate: null,
    endDate: null,
    tags: [],
    status: "active",
    currentRevisionId: "rev-1",
    currentRevision: {
      id: "rev-1",
      experienceId: id,
      content: title,
      source: "manual",
      revisionHash: "hash",
      revisionNumber: 1,
      createdAt: "2026-07-29T00:00:00Z",
    },
    createdAt: "2026-07-29T00:00:00Z",
    updatedAt: "2026-07-29T00:00:00Z",
  };
}

test("outbox batch rolls back every local mutation when one item is invalid", () => {
  const state = stores();
  const first = {
    operationId: "op-batch", entityType: "experience" as const,
    entityId: "exp-batch-1", action: "create" as const, expectedVersion: null,
    payload: { title: "first" }, localPayload: projection("exp-batch-1", "first"),
  };
  assert.throws(() => state.outbox.enqueueMany([
    first,
    { ...first, entityId: "exp-batch-2", payload: { title: "different" },
      localPayload: projection("exp-batch-2", "different") },
  ]), /operationId/u);
  assert.deepEqual(state.database.prepare("SELECT operation_id FROM local_outbox").all(), []);
  assert.equal(state.entities.get("experience", "exp-batch-1"), undefined);
  assert.equal(state.entities.get("experience", "exp-batch-2"), undefined);
  state.database.close();
});

test("a change that a server refused is shown as failed, and the version it had can be taken back", () => {
  const state = stores();
  const id = "exp-2";
  accepted(state, id);
  state.outbox.enqueue({
    operationId: "op-invalid", entityType: "experience", entityId: id,
    action: "update", expectedVersion: 1, payload: { invalid: true },
    localPayload: projection(id, "local"),
  });
  markRefused(state.database, state.codec, "op-invalid", { status: "failed", errorCode: "invalid_experience" });

  const issue = state.recovery.get("experience", id);
  assert.equal(issue?.status, "failed");
  assert.equal(issue?.errorCode, "invalid_experience");
  assert.equal(state.entities.get("experience", id)?.syncStatus, "failed");
  state.recovery.acceptServer("experience", id);
  const restored = state.entities.get("experience", id);
  assert.equal(restored?.syncStatus, "clean");
  assert.equal(restored?.payload.title, "server");
  state.database.close();
});

test("a conflict with a deletion keeps the local text until the user decides", () => {
  const state = stores();
  const id = "exp-3";
  accepted(state, id);
  state.outbox.enqueue({
    operationId: "op-local", entityType: "experience", entityId: id,
    action: "update", expectedVersion: 1, payload: { title: "local" },
    localPayload: projection(id, "local"),
  });
  markRefused(state.database, state.codec, "op-local", {
    status: "conflict", errorCode: "entity_version_conflict",
    server: { version: 2, operation: "delete", payload: {} },
  });

  const issue = state.recovery.get("experience", id);
  assert.equal(issue?.status, "conflict");
  assert.equal(issue?.serverOperation, "delete");
  assert.equal(issue?.localPayload.title, "local");
  state.recovery.acceptServer("experience", id);
  assert.equal(state.entities.get("experience", id)?.operation, "delete");
  state.database.close();
});
