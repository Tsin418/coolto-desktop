import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";

import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { LocalRevisionStore, type PastWrite } from "../src/desktop/main/sync/local-revision-store.js";
import { LocalStoreTrimmer } from "../src/desktop/main/sync/local-store-trimmer.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";
import { DIGEST_VERSION, SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { SyncRecoveryStore } from "../src/desktop/main/sync/sync-recovery-store.js";
import { markRefused } from "./support/blocked-record.js";
import { asOlderVersion } from "./support/old-version-writes.js";

const directory = await mkdtemp(join(tmpdir(), "coolto-trimmer-"));
after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));

function open(name: string) {
  const path = join(directory, `${name}.sqlite`);
  const database = new DatabaseSync(path);
  initializeLocalSyncSchema(database);
  const codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
  return {
    path, database, codec,
    outbox: new LocalOutboxStore(database, codec), entities: new LocalEntityStore(database, codec),
    recovery: new SyncRecoveryStore(database, codec), revisions: new LocalRevisionStore(database, codec),
    trimmer: new LocalStoreTrimmer(database, codec),
  };
}

const write = (
  id: string, title: string, action: EnqueueMutation["action"] = "create",
  entityType: EnqueueMutation["entityType"] = "job_description",
): EnqueueMutation => ({
  operationId: `${id}-${action}-${title}`, entityType, entityId: id, action,
  expectedVersion: action === "create" ? null : 0,
  payload: action === "delete" ? {} : { title }, localPayload: { id, title },
});

type State = ReturnType<typeof open>;
const run = (state: State, rows?: number) => { let steps = 1; while (state.trimmer.step(rows)) steps += 1; return steps; };
const contents = (state: State) => (state.database
  .prepare("SELECT operation_id, payload FROM local_outbox ORDER BY rowid").all() as Array<{ operation_id: string; payload: Uint8Array }>)
  .filter((row) => row.payload[0] !== DIGEST_VERSION).map((row) => row.operation_id);
/** Every stored form of a payload that has to be gone from the files. */
const stored = (state: State, sql: string) => (state.database.prepare(sql).all() as Array<{ payload: Uint8Array }>)
  .map((row) => Buffer.from(row.payload));
const onDisk = (state: State) => Buffer.concat([state.path, `${state.path}-wal`]
  .filter((path) => existsSync(path)).map((path) => readFileSync(path)));

test("a new operation keeps no content, and repeating it is still harmless", () => {
  const state = open("new");
  const create = write("job", "Engineer");
  state.outbox.enqueue(create);
  assert.deepEqual(contents(state), []);
  assert.equal(state.outbox.enqueue(create), create.operationId);
  assert.equal(state.entities.get("job_description", "job")!.localVersion, 1, "not written twice");
  assert.throws(() => state.outbox.enqueue({ ...create, payload: { title: "Other" } }), /已被另一条/u);
  state.database.close();
});

test("operations of 0.1.27 become digests in small steps and still recognize a repeated write", async () => {
  const state = open("old");
  const writes = Array.from({ length: 25 }, (_, index) => write(`job-${index}`, `Title ${index}`));
  await asOlderVersion(async () => state.outbox.enqueueMany(writes));
  assert.equal(contents(state).length, 25);
  assert.equal(state.trimmer.step(10), true);
  assert.equal(contents(state).length, 15, "one step is one small transaction; a kill here leaves the rest for the next start");
  run(state, 10);
  assert.deepEqual(contents(state), []);
  assert.equal(state.outbox.enqueue(writes[3]!), writes[3]!.operationId);
  assert.throws(() => state.outbox.enqueue({ ...writes[3]!, payload: { title: "Other" } }), /已被另一条/u);
  assert.equal(state.entities.get("job_description", "job-3")!.payload.title, "Title 3", "records are untouched");
  assert.equal(state.trimmer.step(), false, "nothing left to do");
  state.database.close();
});

test("the texts of experiences wait until the history has read them", async () => {
  const state = open("history");
  await asOlderVersion(async () => {
    state.outbox.enqueue(write("exp", "One", "create", "experience"));
    state.outbox.enqueue(write("exp", "Two", "update", "experience"));
  });
  run(state);
  assert.equal(contents(state).length, 2);
  let read: PastWrite[] = [];
  state.revisions.seedOnce("experience", 5, (writes) => {
    read = writes;
    return writes.map(({ entityId, createdAt, payload }, index) => ({
      entityId, createdAt, payload, revisionId: `rev-${index}`,
    }));
  });
  assert.deepEqual(read.map((item) => item.payload.title), ["One", "Two"]);
  run(state);
  state.trimmer.shrink();
  assert.deepEqual(contents(state), []);
  assert.deepEqual(state.revisions.list("experience", "exp").map((item) => item.payload.title), ["Two", "One"],
    "shrinking the file keeps the order");
  state.database.close();
});

test("both sides of an open save problem stay, and it can still be decided either way", async () => {
  for (const status of ["conflict", "failed"] as const) {
    const state = open(`problem-${status}`);
    const refused = write("job", "Mine");
    await asOlderVersion(async () => {
      state.outbox.enqueue(refused);
      state.outbox.enqueue(write("other", "Other"));
    });
    markRefused(state.database, state.codec, refused.operationId, {
      status, errorCode: "version_conflict", server: { version: 3, operation: "upsert", payload: { title: "Theirs" } },
    });
    const before = state.recovery.get("job_description", "job");
    run(state);
    state.trimmer.shrink();
    assert.deepEqual(contents(state), [refused.operationId]);
    assert.deepEqual(state.recovery.get("job_description", "job"), before);
    assert.equal(before!.localPayload.title, "Mine");
    state.recovery.acceptServer("job_description", "job");
    assert.equal(state.entities.get("job_description", "job")!.payload.title, "Theirs");
    state.database.close();
  }
});

test("nothing of a deleted record stays, not in the record, the operations, a settled conflict or the files", async () => {
  const state = open("deleted");
  await asOlderVersion(async () => {
    state.outbox.enqueue(write("gone", "Secret"));
    markRefused(state.database, state.codec, "gone-create-Secret", {
      status: "conflict", errorCode: "version_conflict", server: { version: 1, operation: "upsert", payload: { title: "Secret there" } },
    });
    state.outbox.enqueue(write("gone", "", "delete"));
    state.outbox.enqueue(write("kept", "Kept"));
  });
  const secrets = [
    ...stored(state, "SELECT payload FROM local_outbox WHERE action = 'create' AND entity_id = 'gone'"),
    ...stored(state, "SELECT payload FROM sync_entities WHERE entity_id = 'gone'"),
    ...stored(state, "SELECT last_server_payload AS payload FROM sync_entities WHERE entity_id = 'gone'"),
    ...stored(state, "SELECT local_payload AS payload FROM sync_conflicts UNION ALL SELECT server_payload FROM sync_conflicts"),
  ];
  assert.equal(secrets.length, 5);
  assert.ok(secrets.every((secret) => onDisk(state).includes(secret)), "the check can see them");
  run(state);
  state.trimmer.shrink();
  const files = onDisk(state);
  assert.deepEqual(secrets.map((secret) => files.includes(secret)), secrets.map(() => false));
  const gone = state.entities.get("job_description", "gone")!;
  assert.deepEqual([gone.operation, gone.payload], ["delete", {}], "still known as deleted");
  assert.equal(state.entities.get("job_description", "kept")!.payload.title, "Kept");
  assert.equal(state.trimmer.step(), false);
  state.database.close();
});

test("an operation that cannot be read does not stop the others", async () => {
  const state = open("damaged");
  await asOlderVersion(async () => state.outbox.enqueueMany([write("a", "A"), write("b", "B")]));
  state.database.exec("UPDATE local_outbox SET payload = x'00' WHERE entity_id = 'a'");
  run(state);
  assert.deepEqual(contents(state), []);
  state.database.close();
});

test("closing the workspace stops the work that was planned", async () => {
  const state = open("closed");
  state.trimmer.schedule(1);
  state.trimmer.close();
  state.database.close();
  state.trimmer.schedule(1);
  await new Promise((done) => setTimeout(done, 20));
});
