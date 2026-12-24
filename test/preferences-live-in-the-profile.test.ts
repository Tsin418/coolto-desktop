import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

import { careerTargetFingerprint } from "../src/profile/career-targets.js";
import type { PreferenceMutationInputV1 } from "../src/preference/types.js";
import type { ProfileChangeSet } from "../src/profile/types.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ProfileProposalService } = await import("../src/desktop/main/profile/profile-proposal-service.js");
const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");
const { PreferenceProposalService } = await import("../src/desktop/main/preference/preference-proposal-service.js");
const { PreferenceSyncStore } = await import("../src/desktop/main/preference/preference-sync-store.js");
const { createPreferences } = await import("../src/desktop/main/preference/create-preferences.js");

const ownerId = "owner";
const rule = (key: string, value: string | string[], scope: object = { kind: "global" }) =>
  ({ key, value, scope, priority: 50 }) as PreferenceMutationInputV1;

const stores: Array<Awaited<ReturnType<typeof openStore>>> = [];
afterEach(() => { for (const store of stores.splice(0)) store.close(); });

/** An app of the last version with these rules saved, and the next start of the new one. */
async function upgraded(rules: PreferenceMutationInputV1[], filled: ProfileChangeSet = {}) {
  const syncStore = await openStore();
  stores.push(syncStore);
  const profiles = new ProfileSyncStore(ownerId, syncStore, noop);
  const profileProposals = new ProfileProposalService(profiles);
  await profiles.getProfileView();
  if (Object.keys(filled).length) await profileProposals.execute((await profileProposals.prepareUpdate(filled)).id);
  const old = new PreferenceProposalService(ownerId, new PreferenceSyncStore(ownerId, syncStore, noop));
  for (const input of rules) await old.execute((await old.prepareCreate(input)).id);
  const start = () => createPreferences({ ownerId, syncStore, changed: noop, profiles, profileProposals });
  return { profiles, profileProposals, syncStore, start, ...await start() };
}
const target = (role: string, locations: string[], isPrimary: boolean) => ({
  id: crypto.randomUUID(), idKind: "opaque" as const, role, industries: [], locations, isPrimary,
});

test("saved preferences become fields of the profile once, and their readers still get them", async () => {
  const { profiles, profileProposals, preferences, start } = await upgraded([
    rule("resume.tone", "restrained"), rule("resume.bullet_style", "metric_first"),
    rule("resume.avoid_terms", ["赋能", "抓手"]), rule("job_search.work_mode", "remote"),
    rule("job_search.location_priority", ["杭州", "上海"]),
  ]);
  const profile = await profiles.getUserProfile();
  assert.equal(profile.resumeStyle, "restrained");
  assert.equal(profile.resumeBulletStyle, "metric_first");
  assert.deepEqual([...profile.resumeAvoidTerms!].sort(), ["抓手", "赋能"]);
  assert.equal(profile.workMode, "remote");
  assert.deepEqual(profile.careerTargets!.map(({ locations, isPrimary }) => ({ locations, isPrimary })),
    [{ locations: ["杭州", "上海"], isPrimary: true }], "the order of the places is the order of the wish");
  assert.deepEqual((await preferences.listAll({ includeDisabled: true })).map(({ status }) => status),
    Array(5).fill("disabled"), "switched off, not deleted");
  const told = new Map((await preferences.listPreferences()).map(({ key, value }) => [key, value]));
  assert.deepEqual(told.get("job_search.location_priority"), ["杭州", "上海"]);
  assert.equal(told.get("resume.bullet_style"), "metric_first");

  await profileProposals.execute((await profileProposals.prepareUpdate({ workMode: null, resumeStyle: "direct" })).id);
  await start();
  const later = await profiles.getUserProfile();
  assert.equal(later.resumeStyle, "direct", "the next start does not bring the old value back");
  assert.equal(later.workMode, undefined);
});

test("places go before those of the main direction; a rule of another direction stays its own", async () => {
  const main = target("产品经理", ["北京"], true);
  const other = target("数据分析师", ["深圳"], false);
  const { profiles, preferences } = await upgraded([
    rule("job_search.location_priority", ["上海"], { kind: "job_search", targetFingerprint: careerTargetFingerprint(main) }),
    rule("resume.tone", "direct", { kind: "resume", targetFingerprint: careerTargetFingerprint(other) }),
  ], { careerTargets: [main, other] });
  const profile = await profiles.getUserProfile();
  assert.deepEqual(profile.careerTargets!.map(({ role, locations }) => [role, locations]),
    [["产品经理", ["上海", "北京"]], ["数据分析师", ["深圳"]]]);
  assert.equal(profile.resumeStyle, "standard");
  assert.deepEqual((await preferences.listStored()).map(({ key }) => key), ["resume.tone"]);
});

test("one preference that does not fit keeps only itself out of the profile, and stays in use", async () => {
  const words = Array.from({ length: 20 }, (_, index) => `旧词${index}`);
  const { profiles, preferences } = await upgraded([
    rule("resume.avoid_terms", ["赋能"]), rule("resume.bullet_style", "metric_first"), rule("job_search.work_mode", "remote"),
  ], { resumeAvoidTerms: words });
  const profile = await profiles.getUserProfile();
  assert.deepEqual([profile.resumeBulletStyle, profile.workMode], ["metric_first", "remote"]);
  assert.deepEqual(profile.resumeAvoidTerms, words, "a full list loses no word");
  assert.deepEqual((await preferences.listStored()).map(({ value }) => value), [["赋能"]], "and neither does the preference");
});

test("places that make two directions the same leave one of them", async () => {
  const { profiles, preferences } = await upgraded([rule("job_search.location_priority", ["上海"])],
    { careerTargets: [target("产品经理", ["北京"], true), target("产品经理", ["上海", "北京"], false)] });
  assert.deepEqual((await profiles.getUserProfile()).careerTargets!.map(({ locations, isPrimary }) => ({ locations, isPrimary })),
    [{ locations: ["上海", "北京"], isPrimary: true }]);
  assert.deepEqual(await preferences.listStored(), []);
});

test("a move cut short goes on with the preference that counted, not with a weaker one", async () => {
  const main = target("产品经理", [], true);
  const own = { kind: "resume", targetFingerprint: careerTargetFingerprint(main) };
  const enqueue = PreferenceSyncStore.prototype.enqueueUpdate;
  let left = 1;
  PreferenceSyncStore.prototype.enqueueUpdate = function (...input) {
    if (left === 0) throw new Error("the computer went off");
    left -= 1;
    return enqueue.apply(this, input);
  };
  try {
    const { profiles, start } = await upgraded([rule("resume.tone", "restrained"), rule("resume.tone", "direct", own)],
      { careerTargets: [main] });
    PreferenceSyncStore.prototype.enqueueUpdate = enqueue;
    const { preferences } = await start();
    assert.equal((await profiles.getUserProfile()).resumeStyle, "direct");
    assert.deepEqual(await preferences.listStored(), []);
  } finally { PreferenceSyncStore.prototype.enqueueUpdate = enqueue; }
});

test("the assistant is told where a preference from the profile is changed", async () => {
  const { preferences, preferenceProposals } = await upgraded([], { workMode: "remote" });
  const [shown] = await preferences.listPreferences();
  for (const change of ["prepareDisable", "prepareDelete", "prepareEnable"] as const) {
    await assert.rejects(async () => preferenceProposals[change](shown!.id), /prepare_profile_update/u, change);
  }
});

test("a habit confirmed in the conversation shows on the page at once", async () => {
  const { profiles, preferences, preferenceProposals } = await upgraded([], { resumeAvoidTerms: ["抓手"] });
  await preferenceProposals.execute((await preferenceProposals.prepareCreate(rule("resume.avoid_terms", ["赋能"]))).id);
  assert.deepEqual((await profiles.getUserProfile()).resumeAvoidTerms, ["抓手", "赋能"], "it adds to the words already there");
  assert.deepEqual(await preferences.listStored(), []);
  await preferenceProposals.execute((await preferenceProposals.prepareCreate(rule("resume.avoid_terms", ["闭环"]))).id);
  assert.deepEqual((await profiles.getUserProfile()).resumeAvoidTerms, ["抓手", "赋能", "闭环"]);
});
