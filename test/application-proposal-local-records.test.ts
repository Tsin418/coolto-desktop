import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";

import type { ApplicationUpdateInput } from "../src/tracker/types.js";
import { syncScopeKey } from "../src/privacy/local-scope.js";
import type { LocalSyncStore as Store } from "../src/desktop/main/sync/local-sync-store.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-application-proposal-"));
(globalThis as Record<string, unknown>).__applicationProposalElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__applicationProposalElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { SYNC_DATABASE_FILE } = await import("../src/desktop/main/sync/sync-directory.js");
const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { ApplicationProposalService } = await import(
  "../src/desktop/main/application-library/application-proposal-service.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const HASH_FROZEN = "a".repeat(64);
const HASH_REGENERATED = "b".repeat(64);
const HASH_OTHER_RESUME = "c".repeat(64);
const CHANGED = /投递记录已变化，请重新检查后再确认/u;

async function setup() {
  const ownerId = `user-${Math.random().toString(16).slice(2)}`;
  const store: Store = await LocalSyncStore.open("local://desktop", ownerId);
  const databasePath = join(
    userData, "sync", syncScopeKey("local://desktop", ownerId), SYNC_DATABASE_FILE);
  const put = (entityType: "job_description" | "resume", id: string, payload: object) =>
    store.enqueue({
      operationId: crypto.randomUUID(), entityType, entityId: id,
      action: "create", expectedVersion: null, payload: { id, ...payload },
    });
  put("job_description", "jd-1", { title: "Backend JD" });
  put("resume", "res-1", { title: "Resume A", contentHash: HASH_FROZEN });
  const applications = new ApplicationSyncStore(store, () => undefined);
  const proposals = new ApplicationProposalService(store, applications);
  const created = await proposals.prepareCreate({
    jdId: "jd-1", resumeId: "res-1", companyName: "Acme", roleName: "Backend",
    deliveryMethod: "manual",
  });
  const appId = (await proposals.execute(created.id)).id;
  return { store, applications, proposals, appId, databasePath };
}

function correction(overrides: Partial<ApplicationUpdateInput> = {}): ApplicationUpdateInput {
  return {
    jdId: "jd-1", resumeId: "res-1", companyName: "Acme Corp", roleName: "Backend",
    deliveryMethod: "manual", targetUrl: null, appliedAt: null, pendingConfirmation: false,
    companyBusiness: null, roleSummary: null, companyCulture: null, rejectionReason: null,
    ...overrides,
  };
}

function onDatabase<T>(path: string, run: (database: DatabaseSync) => T): T {
  const database = new DatabaseSync(path);
  try { return run(database); } finally { database.close(); }
}

/** The operations noted for a record, in the order they were made. */
function operations(path: string, appId: string) {
  return onDatabase(path, (database) => database.prepare(
    "SELECT operation_id AS id, action FROM local_outbox WHERE entity_id = ? ORDER BY rowid",
  ).all(appId) as Array<{ id: string; action: string }>);
}

/** Only the confirmed version moves, as after a server took the record; the edit counter stays. */
function moveConfirmedVersion(path: string, appId: string): void {
  onDatabase(path, (database) => database.prepare(
    "UPDATE sync_entities SET entity_version = 1 WHERE entity_id = ?").run(appId));
}

test("a status change on a never-synced local Application succeeds", async () => {
  const { store, applications, proposals, appId, databasePath } = await setup();
  try {
    assert.equal(store.getEntity("application", appId)?.entityVersion, 0);
    const handle = await proposals.prepareTransition(appId, { toStatus: "screening" });
    const result = await proposals.execute(handle.id);
    assert.equal("status" in result ? result.status : undefined, "screening");
    assert.equal((await applications.getApplication(appId)).status, "screening");
    const [create, transition, ...more] = operations(databasePath, appId);
    assert.equal(create?.action, "create");
    assert.deepEqual({ ...transition }, { id: handle.id, action: "transition" });
    assert.deepEqual(more, []);
  } finally { store.close(); }
});

test("a correction on a never-synced local Application succeeds", async () => {
  const { store, applications, proposals, appId } = await setup();
  try {
    const proposal = await proposals.prepareUpdate(appId, correction());
    await proposals.execute(proposal.id);
    assert.equal((await applications.getApplication(appId)).companyName, "Acme Corp");
  } finally { store.close(); }
});

test("a delete on a never-synced local Application succeeds", async () => {
  const { store, proposals, appId } = await setup();
  try {
    const handle = await proposals.prepareDelete(appId);
    const tombstone = await proposals.execute(handle.id);
    assert.equal(tombstone.id, appId);
    assert.equal(store.getEntity("application", appId)?.operation, "delete");
  } finally { store.close(); }
});

const kinds = ["transition", "correction", "delete"] as const;

for (const kind of kinds) {
  test(`a ${kind} is rejected when the record changed locally after the proposal`, async () => {
    const { store, applications, proposals, appId } = await setup();
    try {
      const id = await prepare(proposals, kind, appId);
      await applications.updateApplication(appId, correction({ roleName: "Platform" }));
      const before = store.getEntity("application", appId)?.localVersion;
      await assert.rejects(() => proposals.execute(id), CHANGED);
      assert.equal(store.getEntity("application", appId)?.localVersion, before);
      assert.equal((await applications.getApplication(appId)).roleName, "Platform");
    } finally { store.close(); }
  });

  test(`a ${kind} is rejected when the confirmed version moved after the proposal`, async () => {
    const { store, applications, proposals, appId, databasePath } = await setup();
    try {
      const id = await prepare(proposals, kind, appId);
      const localVersion = store.getEntity("application", appId)?.localVersion;
      moveConfirmedVersion(databasePath, appId);
      assert.equal(store.getEntity("application", appId)?.entityVersion, 1);
      assert.equal(store.getEntity("application", appId)?.localVersion, localVersion);
      await assert.rejects(() => proposals.execute(id), CHANGED);
      assert.equal((await applications.getApplication(appId)).status, "applied");
    } finally { store.close(); }
  });
}

async function prepare(
  proposals: InstanceType<typeof ApplicationProposalService>,
  kind: (typeof kinds)[number],
  appId: string,
): Promise<string> {
  if (kind === "transition") {
    return (await proposals.prepareTransition(appId, { toStatus: "screening" })).id;
  }
  if (kind === "correction") return (await proposals.prepareUpdate(appId, correction())).id;
  return (await proposals.prepareDelete(appId)).id;
}

test("the approval card shows the frozen fingerprint when the Resume is unchanged", async () => {
  const { store, applications, proposals, appId, databasePath } = await setup();
  try {
    // The Resume is regenerated after the Application was recorded.
    store.enqueue({
      operationId: crypto.randomUUID(), entityType: "resume", entityId: "res-1",
      action: "update", expectedVersion: 0,
      payload: { id: "res-1", title: "Resume A", contentHash: HASH_REGENERATED },
    });
    const proposal = await proposals.prepareUpdate(appId, correction());
    assert.equal(proposal.resumeContentHashSnapshot, HASH_FROZEN);
    await proposals.execute(proposal.id);
    const stored = await applications.getApplication(appId);
    assert.equal(stored.resumeContentHashSnapshot, proposal.resumeContentHashSnapshot);
    assert.deepEqual(operations(databasePath, appId).map(({ action }) => action), ["create", "update"]);
    assert.equal(store.getEntity("application", appId)?.payload.resumeContentHashSnapshot, HASH_FROZEN);
  } finally { store.close(); }
});

test("the approval card shows the new Resume fingerprint when the Resume changes", async () => {
  const { store, applications, proposals, appId } = await setup();
  try {
    store.enqueue({
      operationId: crypto.randomUUID(), entityType: "resume", entityId: "res-2",
      action: "create", expectedVersion: null,
      payload: { id: "res-2", title: "Resume B", contentHash: HASH_OTHER_RESUME },
    });
    const proposal = await proposals.prepareUpdate(appId, correction({ resumeId: "res-2" }));
    assert.equal(proposal.resumeContentHashSnapshot, HASH_OTHER_RESUME);
    await proposals.execute(proposal.id);
    const stored = await applications.getApplication(appId);
    assert.equal(stored.resumeId, "res-2");
    assert.equal(stored.resumeContentHashSnapshot, HASH_OTHER_RESUME);
  } finally { store.close(); }
});
