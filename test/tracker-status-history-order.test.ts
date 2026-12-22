import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { LocalCreateIdentityStore } from "../src/desktop/main/sync/local-create-identity-store.js";
import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { StatusEventReader } from "../src/desktop/main/tracker/status-event-reader.js";
import type { SyncEntityType } from "../src/sync/types.js";
import { statusHistoryConsistent } from "../src/tracker/status-history.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

test("a status dated before the previous one stays after it in the history", async () => {
  const w = world();
  // The user marks screening by hand on 15 Dec; the Inbox loop then applies an interview
  // invitation received on 12 Dec (it passes the mail's receivedAt as occurredAt).
  await w.store.transitionApplication("app-1", {
    toStatus: "screening", occurredAt: "2026-12-15T10:00:00.000Z",
  });
  const current = await w.store.transitionApplication("app-1", {
    toStatus: "interviewing", occurredAt: "2026-12-12T09:00:00.000Z",
  });
  assert.deepEqual(await w.chain(), ["applied->screening", "screening->interviewing"]);
  assert.equal(
    statusHistoryConsistent({ ...current, syncStatus: "clean" }, await w.events.list("app-1")), true,
    "a history whose last step is the current status is consistent",
  );
  w.close();
});

test("steps recorded within one millisecond keep the order of the status flow", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-16T00:00:00.000Z") });
  // Every pair of ids: the event id is a hash of it, so its order says nothing about time.
  for (const [first, second, third] of [["op-a", "op-b", "op-c"], ["op-c", "op-b", "op-a"], ["op-b", "op-c", "op-a"]]) {
    const w = world();
    await w.store.transitionApplication("app-1", { toStatus: "screening" }, first);
    await w.store.transitionApplication("app-1", { toStatus: "interviewing" }, second);
    const current = await w.store.transitionApplication("app-1", { toStatus: "offer" }, third);
    assert.deepEqual(await w.chain(),
      ["applied->screening", "screening->interviewing", "interviewing->offer"]);
    assert.equal(statusHistoryConsistent(
      { ...current, syncStatus: "clean" }, await w.events.list("app-1")), true);
    w.close();
  }
});

test("a status that is not the last recorded step is still reported as inconsistent", async () => {
  const w = world();
  const current = await w.store.transitionApplication("app-1", { toStatus: "screening" });
  const events = await w.events.list("app-1");
  const stale: ApplicationRecord = { ...current, status: "applied", syncStatus: "clean" };
  assert.equal(statusHistoryConsistent(stale, events), false);
  w.close();
});

test("deleting an application deletes its status history with it, and no other", async () => {
  const w = world();
  w.seed("app-2");
  await w.store.transitionApplication("app-1", { toStatus: "screening", reason: "HR called" });
  await w.store.transitionApplication("app-2", { toStatus: "screening" });
  await w.store.deleteApplication("app-1");
  const events = w.storage.listEntities("application_status_event");
  assert.deepEqual(
    Object.fromEntries(events.map((event) => [event.payload.applicationId, event.operation])),
    { "app-1": "delete", "app-2": "upsert" },
  );
  assert.deepEqual((await w.events.list()).map((event) => event.applicationId), ["app-2"]);
  w.close();
});

test("status events left behind by an earlier delete stay hidden", async () => {
  const w = world();
  await w.store.transitionApplication("app-1", { toStatus: "screening" });
  w.storage.enqueue({ operationId: "old-delete", entityType: "application", entityId: "app-1",
    action: "delete", expectedVersion: 1, payload: {},
    localPayload: w.storage.getEntity("application", "app-1")!.payload });
  assert.deepEqual(await w.events.list(), []);
  assert.deepEqual(await w.events.list("app-1"), []);
  w.close();
});

function world() {
  const database = new DatabaseSync(":memory:");
  initializeLocalSyncSchema(database);
  const codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
  const entities = new LocalEntityStore(database, codec);
  const outbox = new LocalOutboxStore(database, codec);
  const identities = new LocalCreateIdentityStore(database);
  const storage = {
    getEntity: (type: SyncEntityType, id: string) => entities.get(type, id),
    listEntities: (type: SyncEntityType) => entities.list(type),
    resolveCreateIdentity: (type: SyncEntityType, key: string, request: unknown) =>
      identities.resolve(type, key, request),
    enqueue: (mutation: EnqueueMutation) => outbox.enqueue(mutation),
    enqueueMany: (mutations: readonly EnqueueMutation[]) => outbox.enqueueMany(mutations),
  };
  const created = "2026-12-01T08:00:00.000Z";
  const seed = (id: string) => outbox.enqueue({
    operationId: `seed-${id}`, entityType: "application", entityId: id, action: "create",
    expectedVersion: null, createdAt: created,
    payload: {
      id, jdId: null, resumeId: null, companyName: "Acme", roleName: "Backend",
      jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: null,
      deliveryMethod: "manual", targetUrl: null, appliedAt: created, status: "applied",
      pendingConfirmation: false, source: "manual", dedupeKey: null, companyBusiness: null,
      roleSummary: null, companyCulture: null, rejectionReason: null, entityVersion: 1,
      createdAt: created, updatedAt: created,
    },
  });
  seed("app-1");
  const ready = async () => undefined;
  const events = new StatusEventReader(storage, ready);
  return {
    store: new ApplicationSyncStore(storage, () => undefined, ready),
    storage,
    seed,
    events,
    chain: async () => (await events.list("app-1"))
      .map((event) => `${event.fromStatus}->${event.toStatus}`),
    close: () => database.close(),
  };
}
