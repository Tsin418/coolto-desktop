import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

import { ExperienceMutationExecutor } from "../src/desktop/main/experience-library/experience-mutation-executor.js";
import { ExperienceProposalService } from "../src/desktop/main/experience-library/experience-proposal-service.js";
import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import type { SyncEntityType } from "../src/sync/types.js";

const CONFLICT = "经历已变化，请重新检查后再确认";

// Real SQLite entity + outbox stores (the same ones LocalSyncStore wraps), so the
// batch transaction and the outbox merge behave exactly as in the app.
class SqliteLocal {
  readonly database = new DatabaseSync(":memory:");
  readonly #entities: LocalEntityStore;
  readonly #outbox: LocalOutboxStore;

  public constructor() {
    initializeLocalSyncSchema(this.database);
    const codec = new SyncPayloadCodec(Buffer.alloc(32, 7));
    this.#entities = new LocalEntityStore(this.database, codec);
    this.#outbox = new LocalOutboxStore(this.database, codec);
  }

  getEntity(type: SyncEntityType, id: string) { return this.#entities.get(type, id); }
  listEntities(type: SyncEntityType) { return this.#entities.list(type); }
  getSyncIssue() { return undefined; }
  enqueue(mutation: EnqueueMutation) { return this.#outbox.enqueue(mutation); }
  enqueueMany(mutations: readonly EnqueueMutation[]) { return this.#outbox.enqueueMany(mutations); }

  outboxCount(entityId: string): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM local_outbox WHERE entity_id = ?")
      .get(entityId) as { count: number };
    return Number(row.count);
  }
}

function setup() {
  const local = new SqliteLocal();
  const store = local as unknown as LocalSyncStore;
  const proposals = new ExperienceProposalService(
    store,
    new ExperienceMutationExecutor(store, () => undefined),
    async () => undefined,
  );
  return { local, proposals };
}

async function createExperience(
  proposals: ExperienceProposalService,
  title: string,
): Promise<string> {
  const proposal = await proposals.prepareCreate({
    category: "work", title, content: "Built the outbox.",
    organization: "Acme", startDate: "2023-01", tags: ["sync"],
  });
  return proposals.execute(proposal.id).experience!.id;
}

function snapshot(local: SqliteLocal, id: string) {
  const entity = local.getEntity("experience", id)!;
  return {
    localVersion: entity.localVersion,
    entityVersion: entity.entityVersion,
    payload: structuredClone(entity.payload),
    outbox: local.outboxCount(id),
  };
}

test("a batch with two proposals on one Experience is rejected before any write", async () => {
  const { local, proposals } = setup();
  const id = await createExperience(proposals, "Backend engineer");
  const before = snapshot(local, id);
  const a = await proposals.prepareUpdate(id, { title: "Staff engineer" });
  const b = await proposals.prepareUpdate(id, { tags: ["sync", "sqlite"] });

  assert.throws(() => proposals.executeMany([a.id, b.id]), { message: CONFLICT });
  assert.deepEqual(snapshot(local, id), before, "nothing may be half-written");

  // Proposals stay re-checkable: the first one still applies on its own, and the
  // second one is now stale and must be re-read and re-confirmed, never merged silently.
  assert.equal(proposals.execute(a.id).experience?.title, "Staff engineer");
  assert.throws(() => proposals.execute(b.id), { message: CONFLICT });
  const reread = await proposals.prepareUpdate(id, { tags: ["sync", "sqlite"] });
  const final = proposals.execute(reread.id).experience!;
  assert.equal(final.title, "Staff engineer");
  assert.deepEqual(final.tags, ["sync", "sqlite"]);
});

test("a duplicated Experience is rejected even when mixed with other Experiences", async () => {
  const { local, proposals } = setup();
  const first = await createExperience(proposals, "Backend engineer");
  const second = await createExperience(proposals, "Data engineer");
  const before = [snapshot(local, first), snapshot(local, second)];
  const ids = [
    (await proposals.prepareUpdate(second, { title: "Lead data engineer" })).id,
    (await proposals.prepareUpdate(first, { title: "Staff engineer" })).id,
    (await proposals.prepareUpdate(first, { tags: ["sqlite"] })).id,
  ];

  assert.throws(() => proposals.executeMany(ids), { message: CONFLICT });
  assert.deepEqual([snapshot(local, first), snapshot(local, second)], before);
});

test("a batch over different Experiences still succeeds atomically", async () => {
  const { local, proposals } = setup();
  const first = await createExperience(proposals, "Backend engineer");
  const second = await createExperience(proposals, "Data engineer");
  const a = await proposals.prepareUpdate(first, { title: "Staff engineer" });
  const b = await proposals.prepareUpdate(second, { tags: ["sync", "etl"] });

  const results = proposals.executeMany([a.id, b.id]);

  assert.deepEqual(results.map((item) => item.experience?.id), [first, second]);
  assert.equal(local.getEntity("experience", first)?.payload.title, "Staff engineer");
  assert.equal(results[0]?.experience?.title, "Staff engineer");
  assert.deepEqual(results[0]?.experience?.tags, ["sync"]);
  assert.equal(results[1]?.experience?.title, "Data engineer");
  assert.deepEqual(results[1]?.experience?.tags, ["sync", "etl"]);
  assert.throws(() => proposals.execute(a.id), { message: "确认内容已失效，请重新检查" });
});

test("a batch mixing a new Experience with an update to another one still succeeds", async () => {
  const { proposals } = setup();
  const existing = await createExperience(proposals, "Backend engineer");
  const created = await proposals.prepareCreate({
    category: "project", title: "Sync engine", content: "Shipped offline sync.",
    startDate: "2024-03", tags: [],
  });
  const updated = await proposals.prepareUpdate(existing, { title: "Staff engineer" });

  const results = proposals.executeMany([created.id, updated.id]);

  assert.equal(results[0]?.experience?.title, "Sync engine");
  assert.equal(results[1]?.experience?.title, "Staff engineer");
});
