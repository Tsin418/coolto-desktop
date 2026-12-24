import assert from "node:assert/strict";
import test from "node:test";

import type { UserProfile } from "../src/api/types.js";
import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { ProfileProposalExecutor } from "../src/profile/types.js";
import { createPrepareProfileUpdateTool } from "../src/tools/prepare-profile-update.js";

test("profile update is prepared for approval and writes only after acceptance", async () => {
  const profile = createProfile();
  const prepared: unknown[] = [];
  const executed: string[] = [];
  const proposals: ProfileProposalExecutor = {
    prepareImport: async () => { throw new Error("unexpected import path"); },
    prepareUpdate: async (changes) => {
      prepared.push(changes);
      return {
        id: "profile-proposal-1", kind: "manual",
        current: structuredClone(profile), next: {
          ...structuredClone(profile), ...changes,
        } as UserProfile,
        syncStatus: "clean", preparedAt: "2026-08-13T00:00:00Z",
      };
    },
    prepareReapply: async () => { throw new Error("unused"); },
    prepareAcceptServer: async () => { throw new Error("unused"); },
    execute: async (proposalId) => { executed.push(proposalId); return null; },
  };
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("unused"); } },
    importProposalStore: { clear: () => undefined } as never,
    profileProposals: proposals,
  });
  const tool = createPrepareProfileUpdateTool(
    { getUserProfile: async () => profile }, proposals, approvals,
  );

  await tool.execute("update-profile", {
    fullName: "Alice Zhang", phone: "+86 138 0024 6800",
    contactEmail: "alice.zhang@example.com",
  });

  assert.deepEqual(prepared, [{
    fullName: "Alice Zhang", phone: "+86 138 0024 6800",
    contactEmail: "alice.zhang@example.com",
  }]);
  assert.deepEqual(executed, []);
  const pending = approvals.listPending();
  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.actionType, "profile.update");
  assert.equal(pending[0]?.title, "更新个人资料");
  assert.match(pending[0]?.description ?? "", /保存在这台电脑上的个人资料/);
  assert.doesNotMatch(pending[0]?.description ?? "", /Coolto 同步协议/);
  assert.deepEqual(
    pending[0]?.preview.profileFields?.map((field) => ({
      field: field.field, currentValue: field.currentValue,
      proposedValue: field.proposedValue,
    })),
    [
      { field: "fullName", currentValue: null, proposedValue: "Alice Zhang" },
      { field: "phone", currentValue: null, proposedValue: "+86 138 0024 6800" },
      { field: "contactEmail", currentValue: null, proposedValue: "alice.zhang@example.com" },
    ],
  );
  await approvals.resolve(pending[0]!.id, { type: "accept" });
  assert.deepEqual(executed, ["profile-proposal-1"]);
});

test("profile update rejects invalid contact values before creating approval", async () => {
  const profile = createProfile();
  let prepared = false;
  const proposals: ProfileProposalExecutor = {
    prepareImport: async () => { prepared = true; throw new Error("unexpected"); },
    prepareUpdate: async () => { prepared = true; throw new Error("unexpected"); },
    prepareReapply: async () => { throw new Error("unused"); },
    prepareAcceptServer: async () => { throw new Error("unused"); },
    execute: async () => null,
  };
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("unused"); } },
    importProposalStore: { clear: () => undefined } as never,
    profileProposals: proposals,
  });
  const tool = createPrepareProfileUpdateTool(
    { getUserProfile: async () => profile }, proposals, approvals,
  );
  await assert.rejects(tool.execute("invalid-email", { contactEmail: "not-an-email" }), /联系邮箱格式无效/);
  assert.equal(prepared, false);
  assert.deepEqual(approvals.listPending(), []);
});

test("profile update only includes explicitly provided fields and never invents empty ones", async () => {
  const profile = {
    ...createProfile(),
    fullName: "Alice Zhang",
    phone: "+86 138 0024 6800",
    contactEmail: "alice.zhang@example.com",
  };
  const prepared: unknown[] = [];
  const proposals: ProfileProposalExecutor = {
    prepareImport: async () => { throw new Error("unexpected import path"); },
    prepareUpdate: async (changes) => {
      prepared.push(changes);
      return {
        id: "profile-proposal-partial", kind: "manual",
        current: structuredClone(profile), next: { ...structuredClone(profile), ...changes } as UserProfile,
        syncStatus: "clean", preparedAt: "2026-10-18T00:00:00Z",
      };
    },
    prepareReapply: async () => { throw new Error("unused"); },
    prepareAcceptServer: async () => { throw new Error("unused"); },
    execute: async () => null,
  };
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("unused"); } },
    importProposalStore: { clear: () => undefined } as never,
    profileProposals: proposals,
  });
  const tool = createPrepareProfileUpdateTool(
    { getUserProfile: async () => profile }, proposals, approvals,
  );
  await tool.execute("partial-location", { location: "深圳" });
  assert.deepEqual(prepared, [{ location: "深圳" }]);
  assert.equal(Object.keys(prepared[0] as object).includes("fullName"), false);
  assert.equal(Object.keys(prepared[0] as object).includes("phone"), false);
  assert.equal(approvals.listPending().length, 1);
});


function createProfile() {
  return {
    fullName: null, phone: null, contactEmail: null, location: null,
    linkedinUrl: null, githubUrl: null, personalWebsite: null,
    email: "login@example.com", currentTitle: null, currentCompany: null,
    yearsOfExperience: null, careerStage: null, targetRoles: [],
    targetIndustries: [], targetLocations: [], careerTargets: [],
    preferredLanguage: "zh-CN", resumeStyle: null, entityVersion: 1,
    updatedAt: "2026-08-13T00:00:00Z",
  };
}
