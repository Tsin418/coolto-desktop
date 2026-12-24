import assert from "node:assert/strict";
import test from "node:test";

import { planProfileUpdate } from "../src/actions/profile-update-selection.js";
import { profileChanges } from "../src/desktop/main/profile/profile-ipc-validation.js";
import { createProfileUpdateApprovalDraft, createProfileUpdateApprovalPayload } from "../src/profile/approval-draft.js";
import { jobSearchDefaults } from "../src/profile/job-search-defaults.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ProfileProposalService } = await import("../src/desktop/main/profile/profile-proposal-service.js");
const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");

async function world() {
  const local = await openStore();
  const profiles = new ProfileSyncStore("user-1", local, noop);
  await profiles.getUserProfile();
  const proposals = new ProfileProposalService(profiles);
  const save = async (changes: object) => proposals.execute((await proposals.prepareUpdate(profileChanges(changes))).id);
  return { local, profiles, proposals, save };
}
const filled = {
  jobTypes: ["internship", "campus"], workMode: "hybrid", expectedSalary: " 25-30K × 14 ", availability: "两周内",
  certificates: ["CET-6"], languages: ["英语 可工作交流"], resumeBulletStyle: "metric_first", resumeAvoidTerms: ["赋能"],
};

test("what the user looks for is saved with the profile and can be cleared again", async () => {
  const { local, profiles, save } = await world();
  assert.equal("workMode" in await profiles.getUserProfile(), false, "an old profile has none of them");
  await save(filled);
  const saved = await profiles.getUserProfile();
  assert.deepEqual([saved.jobTypes, saved.workMode, saved.expectedSalary, saved.availability], [["campus", "internship"], "hybrid", "25-30K × 14", "两周内"]);
  assert.deepEqual([saved.certificates, saved.languages, saved.resumeBulletStyle, saved.resumeAvoidTerms],
    [["CET-6"], ["英语 可工作交流"], "metric_first", ["赋能"]]);
  await save({ expectedSalary: null, workMode: "", certificates: [] });
  const cleared = await profiles.getUserProfile();
  for (const key of ["expectedSalary", "workMode", "certificates"]) assert.equal(key in cleared, false, key);
  assert.equal(cleared.availability, "两周内");
  assert.equal("expectedSalary" in local.getEntity("user_profile", "user-1")!.payload, false);
});

test("a stored value this version does not know is left out instead of breaking the profile", async () => {
  const { local, profiles } = await world();
  const entity = local.getEntity("user_profile", "user-1")!;
  local.enqueue({
    operationId: "01900000-0000-7000-8000-000000000001", entityType: "user_profile", entityId: "user-1", action: "update",
    expectedVersion: entity.entityVersion, payload: {}, localPayload: { ...entity.payload, workMode: "on_the_moon", availability: "随时" },
  });
  const profile = await profiles.getUserProfile();
  assert.deepEqual([profile.workMode, profile.availability], [undefined, "随时"]);
});

test("cities keep the order the user wrote them in", async () => {
  const { profiles, save } = await world();
  const target = { id: "01900000-0000-4000-8000-000000000001", idKind: "opaque", role: "产品经理", industries: [], locations: ["杭州", "上海"], isPrimary: true };
  await save({ careerTargets: [target] });
  assert.deepEqual((await profiles.getUserProfile()).careerTargets[0]?.locations, ["杭州", "上海"]);
  await save({ careerTargets: [{ ...target, locations: ["上海", "杭州"] }] });
  assert.deepEqual((await profiles.getUserProfile()).careerTargets[0]?.locations, ["上海", "杭州"]);
});

test("the profile takes no identity data, no current pay and no unknown value", () => {
  for (const changes of [
    { expectedSalary: "目前薪资 20K" }, { expectedSalary: "目前 20K，期望 30K" }, { expectedSalary: "currently 20k" }, { availability: "110101199001011234" }, { languages: ["性别：男"] }, { certificates: ["身份证 110101199001011234"] },
  ]) assert.throws(() => profileChanges(changes), /不保存证件号码/u, JSON.stringify(changes));
  assert.doesNotThrow(() => profileChanges({ availability: "目前在职，2 周内到岗" }));
  assert.throws(() => profileChanges({ workMode: "moon" }), /不支持/u);
  assert.throws(() => profileChanges({ certificates: "CET-6" }), /列表/u);
  assert.throws(() => profileChanges({ expectedPay: "1" }), /未知字段/u);
});

test("the approval card names each new field, and accepting it writes them", async () => {
  const { proposals, save } = await world();
  await save({ workMode: "onsite" });
  const proposal = await proposals.prepareUpdate(profileChanges({ workMode: "remote", expectedSalary: "30K", fullName: "小林" }));
  const draft = createProfileUpdateApprovalDraft(proposal);
  assert.deepEqual(draft.preview.items?.map(({ title, fields = [] }) => [title, ...fields.map(({ value }) => value)]),
    [["工作方式", "到岗", "远程"], ["期望薪资", "未设置", "30K"]]);
  const plan = planProfileUpdate({ profileFields: [] }, createProfileUpdateApprovalPayload(proposal));
  assert.deepEqual(plan, { kind: "adjusted", changes: { workMode: "remote", expectedSalary: "30K" } });
});

test("a job search starts from the primary target, then the others", () => {
  const target = (role: string | null, locations: string[], isPrimary = false) =>
    ({ id: role ?? "none", idKind: "opaque" as const, role, industries: [], locations, isPrimary });
  assert.deepEqual(jobSearchDefaults({
    careerTargets: [target("运营", ["北京", "上海"]), target("产品经理", ["杭州", "上海"], true)],
    currentTitle: "助理", jobTypes: ["social"], workMode: "remote",
  }), { keywords: ["产品经理", "运营"], cities: ["杭州", "上海", "北京"], jobTypes: ["social"], workMode: "remote", remote: true });
  assert.deepEqual(jobSearchDefaults({ careerTargets: [], currentTitle: "助理" }),
    { keywords: ["助理"], cities: [], jobTypes: [], workMode: null, remote: false });
  assert.deepEqual(jobSearchDefaults({ currentTitle: null }).keywords, []);
});
