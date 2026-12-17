import assert from "node:assert/strict";
import test from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { ExperienceCreateInput, ExperienceDetail } from "../src/api/types.js";
import {
  createExperienceImportApprovalDraft,
  createExperienceImportApprovalPayload,
} from "../src/import/approval-draft.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import type { ProfileProposalExecutor } from "../src/profile/types.js";

function setup() {
  const store = new ExperienceImportProposalStore();
  const proposal = store.create("text", [
    { category: "project", title: "A", content: "a" },
    { category: "project", title: "B", content: "b" },
  ], [], undefined, [{
    field: "fullName", currentValue: null, proposedValue: "张三",
    selectedByDefault: true, confidence: "high",
  }]);
  const written: string[] = [];
  const profileWrites: unknown[] = [];
  const profiles = {
    prepareImport: async (changes: unknown) => {
      profileWrites.push(changes);
      return { id: "profile-1" };
    },
    execute: async () => undefined,
  } as unknown as ProfileProposalExecutor;
  const approvals = createActionApprovalManager({
    experienceWriter: {
      createExperience: async (input: ExperienceCreateInput) => {
        written.push(input.title);
        return detail(input.title);
      },
    },
    importProposalStore: store,
    profileProposals: profiles,
  });
  const request = () => approvals.request(
    createExperienceImportApprovalDraft(proposal), createExperienceImportApprovalPayload(proposal),
  );
  return { approvals, request, written, profileWrites };
}

test("explicit empty lists import no experience and no profile field", async () => {
  const { approvals, request, written, profileWrites } = setup();
  const pending = await request();
  await approvals.resolve(pending.id, {
    type: "accept", selection: { candidateIds: [], profileFields: [] },
  });
  assert.deepEqual(written, []);
  assert.deepEqual(profileWrites, []);
});

test("a selection object without lists is treated as nothing selected", async () => {
  const { approvals, request, written, profileWrites } = setup();
  const pending = await request();
  await approvals.resolve(pending.id, { type: "accept", selection: {} });
  assert.deepEqual(written, [], "unticked experiences were written");
  assert.deepEqual(profileWrites, [], "unticked profile field was written");
});

test("an empty candidate list still applies the profile fields that stay ticked", async () => {
  const { approvals, request, written, profileWrites } = setup();
  const pending = await request();
  await approvals.resolve(pending.id, {
    type: "accept",
    selection: { candidateIds: [], profileFields: [{ field: "fullName", value: "张三" }] },
  });
  assert.deepEqual(written, []);
  assert.deepEqual(profileWrites, [{ fullName: "张三" }]);
});

test("callers that send no selection at all keep the default selection", async () => {
  const { approvals, request, written, profileWrites } = setup();
  const pending = await request();
  await approvals.resolve(pending.id, { type: "accept" });
  assert.deepEqual(written, ["A", "B"]);
  assert.deepEqual(profileWrites, [{ fullName: "张三" }]);
});

function detail(title: string): ExperienceDetail {
  return {
    id: `exp-${title}`, category: "project", title, organization: null, role: null,
    location: null, startDate: null, endDate: null, tags: [], status: "active",
    currentRevisionId: null, entityVersion: 1, deletedAt: null,
    createdAt: "2026-07-01T00:00:00Z", updatedAt: "2026-07-01T00:00:00Z", revisions: [],
  };
}
