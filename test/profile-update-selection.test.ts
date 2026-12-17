import assert from "node:assert/strict";
import test from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { ProfileProposalService } from "../src/desktop/main/profile/profile-proposal-service.js";
import { ProfileSyncStore } from "../src/desktop/main/profile/profile-sync-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { createPrepareProfileUpdateTool } from "../src/tools/prepare-profile-update.js";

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

async function setup() {
  const local = new FakeLocalSyncStore();
  const profiles = new ProfileSyncStore(
    "owner-1", local as unknown as LocalSyncStore, () => undefined, async () => undefined,
  );
  await profiles.getUserProfile();
  const service = new ProfileProposalService(profiles, async () => undefined);
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("unused"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    profileProposals: service,
  });
  const failures: string[] = [];
  const summaries: string[] = [];
  approvals.subscribe((event) => {
    if (event.type === "approval.failed") failures.push(event.message);
    if (event.type === "approval.completed") summaries.push(event.summary);
  });
  const tool = createPrepareProfileUpdateTool(profiles, service, approvals);
  const writes = () => local.entities.get("owner-1")!.localVersion;
  const propose = async (params: Record<string, unknown>) => {
    await tool.execute("update-profile", params as never);
    const card = approvals.listPending()[0];
    assert.ok(card, "a profile approval card is pending");
    return card;
  };
  const accept = (id: string, profileFields?: Array<{ field: string; value: string }>) =>
    approvals.resolve(id, profileFields
      ? { type: "accept", selection: { profileFields, candidateIds: [] } }
      : { type: "accept" });
  return { profiles, local, service, failures, summaries, writes, propose, accept };
}

const CONTACT = { fullName: "Alice Zhang", phone: "+86 138 0024 6800", contactEmail: "alice@example.com" };

test("an unticked profile field is not written", async () => {
  const env = await setup();
  const card = await env.propose(CONTACT);
  await env.accept(card.id, [
    { field: "fullName", value: "Alice Zhang" }, { field: "contactEmail", value: "alice@example.com" },
  ]);
  const profile = await env.profiles.getUserProfile();
  assert.deepEqual(env.failures, []);
  assert.equal(profile.fullName, "Alice Zhang");
  assert.equal(profile.contactEmail, "alice@example.com");
  assert.equal(profile.phone, null, "the unticked phone keeps its current value");
});

test("an edited value is written instead of the proposed one", async () => {
  const env = await setup();
  const card = await env.propose(CONTACT);
  await env.accept(card.id, [
    { field: "fullName", value: "  Alice Z.  " }, { field: "phone", value: "+86 138 0024 6800" },
    { field: "contactEmail", value: "alice@work.example" },
  ]);
  const profile = await env.profiles.getUserProfile();
  assert.deepEqual(env.failures, []);
  assert.equal(profile.fullName, "Alice Z.");
  assert.equal(profile.contactEmail, "alice@work.example");
  assert.equal(profile.phone, "+86 138 0024 6800");
});

test("an empty selection writes nothing", async () => {
  const env = await setup();
  const before = env.writes();
  const card = await env.propose(CONTACT);
  await env.accept(card.id, []);
  assert.deepEqual(env.failures, []);
  assert.equal(env.writes(), before);
  assert.equal((await env.profiles.getUserProfile()).fullName, null);
  assert.match(env.summaries.at(-1) ?? "", /未变更/u);
});

test("career changes shown as fixed items still apply when contact fields are unticked", async () => {
  const env = await setup();
  const card = await env.propose({
    fullName: "Alice Zhang", currentTitle: "前端工程师",
    careerTargets: [{ role: "高级前端工程师", locations: ["上海"], isPrimary: true }],
  });
  await env.accept(card.id, []);
  const profile = await env.profiles.getUserProfile();
  assert.deepEqual(env.failures, []);
  assert.equal(profile.fullName, null);
  assert.equal(profile.currentTitle, "前端工程师");
  assert.deepEqual(profile.careerTargets.map((target) => [target.role, target.locations]), [
    ["高级前端工程师", ["上海"]],
  ]);
});

test("fields outside the proposal and invalid edits are rejected without writing", async () => {
  const env = await setup();
  const before = env.writes();
  const cases: Array<[Array<{ field: string; value: string }>, RegExp]> = [
    [[{ field: "location", value: "上海" }], /只能确认当前提案中的个人资料字段/u],
    [[{ field: "contactEmail", value: "not-an-email" }], /联系邮箱格式无效/u],
    [[{ field: "fullName", value: "   " }], /不能为空/u],
    [[{ field: "fullName", value: "名".repeat(321) }], /过长|320/u],
  ];
  for (const [selection, message] of cases) {
    const card = await env.propose(CONTACT);
    await env.accept(card.id, selection);
    assert.match(env.failures.at(-1) ?? "", message);
  }
  assert.equal(env.failures.length, cases.length);
  assert.equal(env.writes(), before);
});

test("a changed profile is not overwritten by an adjusted selection", async () => {
  const env = await setup();
  const card = await env.propose(CONTACT);
  await env.service.execute((await env.service.prepareUpdate({ location: "深圳" })).id);
  const before = env.writes();
  await env.accept(card.id, [{ field: "fullName", value: "Alice Zhang" }]);
  assert.match(env.failures.at(-1) ?? "", /个人资料已变化/u);
  assert.equal(env.writes(), before);
});

test("an accept without a selection keeps writing the whole proposal", async () => {
  const env = await setup();
  const card = await env.propose(CONTACT);
  await env.accept(card.id);
  const profile = await env.profiles.getUserProfile();
  assert.deepEqual(env.failures, []);
  assert.equal(profile.fullName, "Alice Zhang");
  assert.equal(profile.phone, "+86 138 0024 6800");
  assert.equal(profile.contactEmail, "alice@example.com");
});
