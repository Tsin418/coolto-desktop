import assert from "node:assert/strict";
import test from "node:test";

import { ProfileProposalService } from "../src/desktop/main/profile/profile-proposal-service.js";
import {
  toProfileLocalPayload,
  toProfileServerPushPayload,
  toUserProfile,
} from "../src/desktop/main/profile/profile-sync-mapping.js";
import { ProfileSyncStore } from "../src/desktop/main/profile/profile-sync-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";

const storedPayload = {
  fullName: "张三", contactEmail: null, phone: null, location: null, linkedinUrl: null,
  githubUrl: null, personalWebsite: null, currentTitle: null, currentCompany: null,
  yearsOfExperience: null, careerStage: "legacy-stage", targetRoles: [], targetIndustries: [],
  targetLocations: [], careerTargets: [], preferredLanguage: "zh-CN", resumeStyle: "standard",
};

class FakeLocalSyncStore {
  readonly entities = new Map<string, LocalEntity>([["owner-1", {
    entityType: "user_profile", entityId: "owner-1", entityVersion: 3, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: "2026-01-01T00:00:00Z",
    payload: structuredClone(storedPayload),
  }]]);
  getEntity(_type: string, id: string) { return this.entities.get(id); }
  enqueue(mutation: EnqueueMutation) {
    const current = this.entities.get(mutation.entityId)!;
    // LocalOutboxStore replaces the whole local payload with localPayload.
    this.entities.set(mutation.entityId, { ...current, localVersion: current.localVersion + 1,
      syncStatus: "pending", payload: mutation.localPayload ?? mutation.payload });
    return mutation.operationId;
  }
  getSyncIssue() { return undefined; }
}

test("editing another field keeps a stored unrecognized careerStage readable", async () => {
  const local = new FakeLocalSyncStore();
  const store = new ProfileSyncStore(
    "owner-1", local as unknown as LocalSyncStore, () => undefined, async () => undefined,
  );
  const proposals = new ProfileProposalService(store, async () => undefined);
  const proposal = await proposals.prepareUpdate({ phone: "13800000000" });
  await proposals.execute(proposal.id);
  const after = await store.getUserProfile();
  assert.equal(after.phone, "13800000000");
  assert.equal(after.careerStage, "legacy-stage");
  assert.equal(local.entities.get("owner-1")!.payload.careerStage, "legacy-stage");
});

test("local payload keeps an unrecognized careerStage; push payload still omits it", () => {
  const profile = toUserProfile({
    entityType: "user_profile", entityId: "owner-1", entityVersion: 3, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: "2026-01-01T00:00:00Z",
    payload: structuredClone(storedPayload),
  });
  assert.equal(toProfileLocalPayload(profile).careerStage, "legacy-stage");
  assert.equal("careerStage" in toProfileServerPushPayload(profile), false);
  assert.equal(
    toProfileLocalPayload({ ...profile, careerStage: "career_change" }).careerStage,
    "career_switcher",
  );
});
