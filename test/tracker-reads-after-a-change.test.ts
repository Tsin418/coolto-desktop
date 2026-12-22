import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { SyncRecoveryStore } from "../src/desktop/main/sync/sync-recovery-store.js";
import { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { NoteSyncStore } from "../src/desktop/main/tracker/note-sync-store.js";
import { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import { TrackerRecoveryService } from "../src/desktop/main/tracker/tracker-recovery-service.js";

const AT = "2026-12-22T13:00:00.000Z";

const round = (id: string, applicationId: string) => ({
  id, applicationId, roundNumber: 1, interviewType: "technical", status: "scheduled", scheduledAt: AT,
  timezone: "Asia/Shanghai", durationMinutes: 45, locationOrLink: null, interviewer: null, createdAt: AT, updatedAt: AT,
});

function tracker(applications: number) {
  const database = new DatabaseSync(":memory:");
  initializeLocalSyncSchema(database);
  const codec = new SyncPayloadCodec(randomBytes(32));
  let decoded: string[] = [];
  const decode = codec.decode.bind(codec);
  codec.decode = ((bytes: Uint8Array) => {
    const value = decode(bytes) as { kind?: string };
    decoded.push(value.kind ?? "?");
    return value;
  }) as typeof codec.decode;
  const entities = new LocalEntityStore(database, codec);
  const outbox = new LocalOutboxStore(database, codec);
  const recovery = new SyncRecoveryStore(database, codec);
  const store = {
    getEntity: entities.get.bind(entities), listEntities: entities.list.bind(entities),
    listReadableEntities: entities.listReadable.bind(entities), liveEntityIds: entities.liveIds.bind(entities),
    listSyncIssueIds: entities.issueIds.bind(entities), getSyncIssue: recovery.get.bind(recovery),
  } as unknown as LocalSyncStore;
  const save = (entityType: string, entityId: string, payload: Record<string, unknown>, action = "create") =>
    outbox.enqueue({
      operationId: `${action}-${entityId}`, entityType, entityId, action,
      expectedVersion: action === "create" ? null : 0, payload: { kind: entityType, ...payload }, createdAt: AT,
    } as never);
  for (let index = 0; index < applications; index += 1) {
    save("application", `app-${index}`, {});
    save("interview_round", `round-${index}`, round(`round-${index}`, `app-${index}`));
  }
  return {
    database, save, store,
    interviews: new InterviewSyncStore(store, () => undefined),
    notes: new NoteSyncStore(store, () => undefined),
    reminders: new ReminderSyncStore(store, () => undefined),
    reads: () => { const now = decoded; decoded = []; return now; },
  };
}

const count = (reads: string[], kind: string) => reads.filter((read) => read === kind).length;

/** The tracker page loads these lists together after every change. */
test("the lists of the tracker decrypt the applications once together, and again after a change", async () => {
  const { interviews, notes, reads, reminders, save } = tracker(5);
  reads();
  assert.equal((await interviews.list()).length, 5);
  await reminders.list();
  await notes.list();
  assert.equal(count(reads(), "application"), 5);

  save("application", "app-2", {}, "delete");
  assert.deepEqual((await interviews.list()).map((item) => item.id).sort(), ["round-0", "round-1", "round-3", "round-4"]);
  save("application", "app-9", {});
  save("interview_round", "round-9", round("round-9", "app-9"));
  assert.equal((await interviews.list()).length, 5);
});

test("looking for save problems decrypts only the records that have one", async () => {
  const { database, reads, store } = tracker(5);
  const recovery = new TrackerRecoveryService(store, () => undefined);
  reads();
  assert.deepEqual(await recovery.list(), []);
  assert.deepEqual(reads(), []);

  for (const table of ["sync_entities SET sync_status", "local_outbox SET status"]) {
    database.exec(`UPDATE ${table} = 'failed' WHERE entity_id IN ('app-1', 'round-3')`);
  }
  database.exec("UPDATE sync_entities SET payload = x'00' WHERE entity_id = 'round-3'");
  assert.deepEqual((await recovery.list()).map((item) => item.entityId), ["app-1"], "one that cannot be read is left out");
});
