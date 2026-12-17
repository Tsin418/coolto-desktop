import assert from "node:assert/strict";
import test from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { ExperienceCreateInput, ExperienceDetail } from "../src/api/types.js";
import type { ApprovalRequest } from "../src/approvals/types.js";
import {
  createExperienceImportApprovalDraft,
  createExperienceImportApprovalPayload,
} from "../src/import/approval-draft.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { ProfileProposalService } from "../src/desktop/main/profile/profile-proposal-service.js";
import { ProfileSyncStore } from "../src/desktop/main/profile/profile-sync-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";

class FakeLocalSyncStore {
  readonly entities = new Map<string, LocalEntity>();
  getEntity(_type: string, id: string) { return this.entities.get(id); }
  enqueue(mutation: EnqueueMutation) {
    const current = this.entities.get(mutation.entityId);
    this.entities.set(mutation.entityId, {
      entityType: mutation.entityType, entityId: mutation.entityId,
      entityVersion: current?.entityVersion ?? 0, localVersion: (current?.localVersion ?? 0) + 1,
      syncStatus: "pending", operation: "upsert", changedAt: "2026-10-18T00:00:00Z",
      payload: mutation.localPayload ?? mutation.payload,
    });
    return mutation.operationId;
  }
  getSyncIssue() { return undefined; }
}

/** What the approval card pre-ticks: every item without a warning plus default profile fields. */
function defaultCardSelection(request: ApprovalRequest) {
  return {
    candidateIds: (request.preview.items ?? [])
      .filter((item) => item.id && !item.warning).map((item) => item.id!),
    profileFields: (request.preview.profileFields ?? [])
      .filter((field) => field.selectedByDefault)
      .map((field) => ({ field: field.field, value: field.proposedValue })),
  };
}

test("retry after a partial import failure saves only what is left", async () => {
  const local = new FakeLocalSyncStore();
  const profiles = new ProfileSyncStore(
    "owner-1", local as unknown as LocalSyncStore, () => undefined, async () => undefined,
  );
  await profiles.getUserProfile();
  const store = new ExperienceImportProposalStore();
  const proposal = store.create("text", [
    { category: "project", title: "Ok", content: "a" },
    { category: "project", title: "Flaky", content: "b" },
  ], [], undefined, [{
    field: "fullName", currentValue: null, proposedValue: "张三",
    selectedByDefault: true, confidence: "high",
  }]);
  let failFlaky = true;
  const written: string[] = [];
  const approvals = createActionApprovalManager({
    experienceWriter: {
      createExperience: async (input: ExperienceCreateInput) => {
        if (input.title === "Flaky" && failFlaky) {
          failFlaky = false;
          throw new Error("temporary failure");
        }
        written.push(input.title);
        return detail(input.title);
      },
    },
    importProposalStore: store,
    profileProposals: new ProfileProposalService(profiles, async () => undefined),
  });
  const first = await approvals.request(
    createExperienceImportApprovalDraft(proposal), createExperienceImportApprovalPayload(proposal),
  );
  await approvals.resolve(first.id, { type: "accept", selection: defaultCardSelection(first) });
  assert.equal((await profiles.getUserProfile()).fullName, "张三");

  const retry = approvals.listPending()[0];
  assert.ok(retry, "a retry approval is offered");
  assert.deepEqual(retry.preview.items?.map((item) => item.title), ["Flaky"]);
  assert.equal(retry.preview.profileFields, undefined, "applied profile fields are not offered again");
  assert.deepEqual(store.get(proposal.id).profileFields, []);

  await approvals.resolve(retry.id, { type: "accept", selection: defaultCardSelection(retry) });
  assert.deepEqual(written, ["Ok", "Flaky"]);
  assert.equal(approvals.listPending().length, 0);
  assert.equal((await profiles.getUserProfile()).fullName, "张三");
});

function detail(title: string): ExperienceDetail {
  return {
    id: `exp-${title}`, category: "project", title, organization: null, role: null,
    location: null, startDate: null, endDate: null, tags: [], status: "active",
    currentRevisionId: null, entityVersion: 1, deletedAt: null,
    createdAt: "2026-07-01T00:00:00Z", updatedAt: "2026-07-01T00:00:00Z", revisions: [],
  };
}
