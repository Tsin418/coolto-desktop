import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { createProfileLocalPayloadMerger } from "../src/desktop/main/profile/profile-local-sync-adapter.js";
import {
  toProfileLocalPayload,
  toProfileServerPushPayload,
  toUserProfile,
} from "../src/desktop/main/profile/profile-sync-mapping.js";
import { LocalEntityStore } from "../src/desktop/main/sync/local-entity-store.js";
import { LocalOutboxStore } from "../src/desktop/main/sync/local-outbox-store.js";
import { SyncRecoveryStore } from "../src/desktop/main/sync/sync-recovery-store.js";
import { SyncPayloadCodec } from "../src/desktop/main/sync/payload-codec.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import { markAccepted, markRefused } from "./support/blocked-record.js";

const ownerId = "owner-profile-roundtrip";

test("the id of a target role survives a save, a restart and an accepted server version", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-profile-target-id-"));
  const path = join(directory, "local-sync.sqlite");
  const codec = new SyncPayloadCodec(Buffer.alloc(32, 13));
  let database: DatabaseSync | undefined;
  let restarted: DatabaseSync | undefined;
  let fresh: DatabaseSync | undefined;
  try {
    database = new DatabaseSync(path);
    initializeLocalSyncSchema(database);
    seedAccepted(database, codec);
    const entities = new LocalEntityStore(database, codec);
    const first = toUserProfile(entities.get("user_profile", ownerId)!);
    const opaqueId = first.careerTargets![0]!.id;
    assert.match(opaqueId, /^[0-9a-f-]{36}$/u);
    const localPayload = toProfileLocalPayload(first);
    const remotePayload = toProfileServerPushPayload(first);
    assert.equal("careerTargets" in remotePayload, false);
    assert.deepEqual(remotePayload.targetRoles, first.targetRoles);
    new LocalOutboxStore(database, codec).enqueue({
      operationId: "profile-roundtrip-update", entityType: "user_profile", entityId: ownerId,
      action: "update", expectedVersion: 1, payload: remotePayload, localPayload,
    });
    assert.equal(toUserProfile(entities.get("user_profile", ownerId)!).careerTargets![0]!.id, opaqueId);
    database.close();
    database = undefined;

    restarted = new DatabaseSync(path);
    initializeLocalSyncSchema(restarted);
    const restartedMerger = createProfileLocalPayloadMerger(restarted, ownerId);
    const restartedEntities = new LocalEntityStore(restarted, codec);
    assert.equal(toUserProfile(restartedEntities.get("user_profile", ownerId)!).careerTargets![0]!.id, opaqueId);
    markRefused(restarted, codec, "profile-roundtrip-update", {
      status: "conflict", errorCode: "entity_version_conflict",
      server: { version: 4, operation: "upsert", payload: serverPayload({ currentCompany: "Conflict Server" }) },
    });
    new SyncRecoveryStore(restarted, codec, restartedMerger)
      .acceptServer("user_profile", ownerId);
    const accepted = toUserProfile(restartedEntities.get("user_profile", ownerId)!);
    assert.equal(accepted.currentCompany, "Conflict Server");
    assert.equal(accepted.careerTargets![0]!.id, opaqueId);
    restarted.close();
    restarted = undefined;

    fresh = new DatabaseSync(join(directory, "fresh.sqlite"));
    initializeLocalSyncSchema(fresh);
    seedAccepted(fresh, codec);
    const freshProfile = toUserProfile(
      new LocalEntityStore(fresh, codec).get("user_profile", ownerId)!,
    );
    assert.notEqual(freshProfile.careerTargets![0]!.id, opaqueId);
    assert.equal(freshProfile.careerTargets![0]!.idKind, "opaque");
    assert.equal(freshProfile.careerTargets![0]!.role, first.careerTargets![0]!.role);
    fresh.close();
    fresh = undefined;
  } finally {
    for (const handle of [database, restarted, fresh]) {
      try { handle?.close(); } catch { /* cleanup only */ }
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("a server version whose targets contradict each other is not accepted, and nothing changes", () => {
  const database = new DatabaseSync(":memory:");
  const codec = new SyncPayloadCodec(Buffer.alloc(32, 17));
  try {
    initializeLocalSyncSchema(database);
    seedAccepted(database, codec);
    const entities = new LocalEntityStore(database, codec);
    const current = toUserProfile(entities.get("user_profile", ownerId)!);
    new LocalOutboxStore(database, codec).enqueue({
      operationId: "profile-contradiction", entityType: "user_profile", entityId: ownerId,
      action: "update", expectedVersion: 1, payload: toProfileServerPushPayload(current),
      localPayload: toProfileLocalPayload(current),
    });
    markRefused(database, codec, "profile-contradiction", {
      status: "conflict", errorCode: "entity_version_conflict",
      server: { version: 2, operation: "upsert", payload: serverPayload({ targetRoles: ["工程师"] }) },
    });
    const before = entities.get("user_profile", ownerId);
    const recovery = new SyncRecoveryStore(database, codec, createProfileLocalPayloadMerger(database, ownerId));
    assert.throws(() => recovery.acceptServer("user_profile", ownerId), /不一致/u);
    assert.deepEqual(entities.get("user_profile", ownerId), before);
    assert.equal(recovery.get("user_profile", ownerId)?.status, "conflict", "the user can still decide");
  } finally {
    database.close();
  }
});

/** The profile as an older version had it after its server took it. */
function seedAccepted(database: DatabaseSync, codec: SyncPayloadCodec): void {
  const merged = createProfileLocalPayloadMerger(database, ownerId)("user_profile", undefined, serverPayload());
  new LocalOutboxStore(database, codec).enqueue({
    operationId: "profile-seed", entityType: "user_profile", entityId: ownerId,
    action: "create", expectedVersion: null, payload: serverPayload(), localPayload: merged,
  });
  markAccepted(database, codec, "profile-seed", 1, merged);
}

function serverPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    fullName: "Local User", contactEmail: null, phone: "+852 1234 5678", location: "Hong Kong",
    linkedinUrl: null, githubUrl: null, personalWebsite: null, currentTitle: "Product Manager",
    currentCompany: "Old Company", yearsOfExperience: 5, careerStage: "career_change",
    careerTargets: [{ role: "Product Manager", industries: ["SaaS"], locations: ["Hong Kong"], isPrimary: true }],
    targetRoles: ["Product Manager"], targetIndustries: ["SaaS"], targetLocations: ["Hong Kong"],
    preferredLanguage: "en-US", resumeStyle: "standard", ...overrides,
  };
}
