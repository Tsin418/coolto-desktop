import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import { ApplicationProposalService } from "../src/desktop/main/application-library/application-proposal-service.js";
import { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { LocalCreateIdentityStore } from "../src/desktop/main/sync/local-create-identity-store.js";
import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { StatusEventReader } from "../src/desktop/main/tracker/status-event-reader.js";
import type { SyncEntityType } from "../src/sync/types.js";

const now = "2026-11-20T08:00:00.000Z";
const hash = "a".repeat(64);
const occurredAt = "2026-12-01T09:00:00.000Z";

test("a transition with a reason keeps the status, rejection reason and one status event", async () => {
  const { storage, store, events } = harness();
  try {
    const record = await store.transitionApplication("app-1", {
      toStatus: "rejected", occurredAt, reason: "Role filled internally",
    }, "op-reject-1");

    assert.equal(record.status, "rejected");
    assert.equal(record.rejectionReason, "Role filled internally");
    const history = await events.list("app-1");
    assert.equal(history.length, 1);
    assert.equal(history[0]?.applicationId, "app-1");
    assert.equal(history[0]?.fromStatus, "applied");
    assert.equal(history[0]?.toStatus, "rejected");
    assert.equal(history[0]?.reason, "Role filled internally");
    assert.equal(history[0]?.occurredAt, occurredAt);
    assert.equal(history[0]?.operationId, "op-reject-1");
    assert.deepEqual(storage.outboxActions(), [
      "application:transition", "application_status_event:create",
    ]);
  } finally {
    storage.close();
  }
});

test("a non-rejection reason stays on the event, not on rejectionReason", async () => {
  const { storage, store, events } = harness();
  try {
    const record = await store.transitionApplication("app-1", {
      toStatus: "screening", reason: "HR contacted",
    });
    assert.equal(record.status, "screening");
    assert.equal(record.rejectionReason, null);
    const [event] = await events.list("app-1");
    assert.equal(event?.reason, "HR contacted");
    assert.ok(Number.isFinite(Date.parse(event?.occurredAt ?? "")), "occurredAt defaults to now");
  } finally {
    storage.close();
  }
});

test("retrying the same transition operation does not duplicate the status event", async () => {
  const { storage, store, events } = harness();
  try {
    const input = { toStatus: "rejected" as const, occurredAt, reason: "Role filled internally" };
    await store.transitionApplication("app-1", input, "op-retry-1");
    const writes = storage.outboxCount();

    const retried = await store.transitionApplication("app-1", input, "op-retry-1");

    assert.equal(retried.status, "rejected");
    assert.equal(storage.outboxCount(), writes);
    assert.equal((await events.list("app-1")).length, 1);
    await assert.rejects(
      store.transitionApplication("app-1", { ...input, reason: "Other reason" }, "op-retry-1"),
      /operationId/u,
    );
    assert.equal((await events.list("app-1")).length, 1);
  } finally {
    storage.close();
  }
});

test("the transition and its status event commit or roll back together", async () => {
  const { storage, store, events } = harness();
  try {
    storage.poisonNextBatch = true;
    await assert.rejects(
      store.transitionApplication("app-1", { toStatus: "screening", reason: "HR contacted" }),
    );
    assert.equal((await store.getApplication("app-1")).status, "applied");
    assert.equal((await events.list("app-1")).length, 0);
    assert.equal(storage.outboxCount(), 0);
  } finally {
    storage.close();
  }
});

test("an approved transition proposal shows up in the status history", async () => {
  const { storage, store, events } = harness();
  try {
    const proposals = new ApplicationProposalService(storage, store);
    const handle = await proposals.prepareTransition("app-1", {
      toStatus: "screening", occurredAt, reason: "Recruiter call booked",
    });
    await proposals.execute(handle.id);

    const history = await events.list("app-1");
    assert.equal(history.length, 1);
    assert.equal(history[0]?.operationId, handle.id);
    assert.equal(history[0]?.reason, "Recruiter call booked");
    assert.equal(history[0]?.occurredAt, occurredAt);
  } finally {
    storage.close();
  }
});

function harness() {
  const storage = new SqliteApplicationStorage();
  storage.seed("job_description", "jd-1", { title: "JD snapshot" });
  storage.seed("resume", "resume-1", { title: "Resume snapshot", contentHash: hash });
  storage.seed("application", "app-1", applicationPayload());
  const store = new ApplicationSyncStore(storage, () => {}, async () => {});
  const events = new StatusEventReader(storage, async () => {});
  return { storage, store, events };
}

/** Real SQLite entity/outbox stores, as LocalSyncStore wires them. */
class SqliteApplicationStorage {
  public poisonNextBatch = false;
  readonly #database = new DatabaseSync(":memory:");
  readonly #codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
  readonly #entities: LocalEntityStore;
  readonly #outbox: LocalOutboxStore;
  readonly #identities: LocalCreateIdentityStore;

  public constructor() {
    initializeLocalSyncSchema(this.#database);
    this.#entities = new LocalEntityStore(this.#database, this.#codec);
    this.#outbox = new LocalOutboxStore(this.#database, this.#codec);
    this.#identities = new LocalCreateIdentityStore(this.#database);
  }

  public getEntity(entityType: SyncEntityType, entityId: string) {
    return this.#entities.get(entityType, entityId);
  }

  public listEntities(entityType: SyncEntityType) {
    return this.#entities.list(entityType);
  }

  public resolveCreateIdentity(entityType: SyncEntityType, key: string, request: unknown) {
    return this.#identities.resolve(entityType, key, request);
  }

  public enqueue(mutation: EnqueueMutation): string {
    return this.#outbox.enqueue(mutation);
  }

  public enqueueMany(mutations: readonly EnqueueMutation[]): string[] {
    if (!this.poisonNextBatch) return this.#outbox.enqueueMany(mutations);
    this.poisonNextBatch = false;
    // Reusing the first operationId with another payload fails after every real write.
    const first = mutations[0]!;
    return this.#outbox.enqueueMany([...mutations, { ...first, payload: { poisoned: true } }]);
  }

  public seed(entityType: SyncEntityType, entityId: string, payload: Record<string, unknown>) {
    this.#database.prepare(`
      INSERT INTO sync_entities (
        entity_type, entity_id, entity_version, local_version, sync_status,
        operation, changed_at, payload
      ) VALUES (?, ?, 1, 1, 'clean', 'upsert', ?, ?)
    `).run(entityType, entityId, now, this.#codec.encode(payload));
  }

  public outboxCount(): number {
    const row = this.#database.prepare("SELECT COUNT(*) AS count FROM local_outbox")
      .get() as { count: number };
    return row.count;
  }

  public outboxActions(): string[] {
    const rows = this.#database.prepare("SELECT entity_type, action FROM local_outbox")
      .all() as Array<{ entity_type: string; action: string }>;
    return rows.map((row) => `${row.entity_type}:${row.action}`).sort();
  }

  public close(): void {
    this.#database.close();
  }
}

function applicationPayload(): Record<string, unknown> {
  return {
    id: "app-1", jdId: "jd-1", resumeId: "resume-1",
    companyName: "Coolto", roleName: "Engineer",
    jdTitleSnapshot: "JD snapshot", resumeTitleSnapshot: "Resume snapshot",
    resumeContentHashSnapshot: hash, deliveryMethod: "manual", targetUrl: null,
    appliedAt: now, status: "applied", pendingConfirmation: false, source: "manual",
    dedupeKey: null, companyBusiness: null, roleSummary: null,
    companyCulture: null, rejectionReason: null, entityVersion: 1,
    createdAt: now, updatedAt: now,
  };
}
