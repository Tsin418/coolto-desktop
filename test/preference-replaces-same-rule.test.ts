import assert from "node:assert/strict";
import test from "node:test";

import { noop, openStore, ready } from "./support/tracker-real-store.js";
import type { PreferenceMutationInputV1 } from "../src/preference/types.js";

const { PreferenceProposalService } = await import("../src/desktop/main/preference/preference-proposal-service.js");
const { PreferenceSyncStore } = await import("../src/desktop/main/preference/preference-sync-store.js");

// A second "简历语气" stood next to the first one: both read 已启用 and only one was ever used.
async function world() {
  const owner = "user-1";
  const store = new PreferenceSyncStore(owner, await openStore(), noop, ready);
  const proposals = new PreferenceProposalService(owner, store, ready);
  const save = async (input: PreferenceMutationInputV1) =>
    proposals.execute((await proposals.prepareCreate(input)).id);
  return { store, proposals, save };
}
const tone = (value: string, scope: PreferenceMutationInputV1["scope"] = { kind: "global" }) =>
  ({ key: "resume.tone", value, scope, priority: 50 }) as PreferenceMutationInputV1;

test("a new value for the same rule replaces the old one after confirmation", async () => {
  const { store, proposals, save } = await world();
  const first = await save(tone("direct"));
  const proposal = await proposals.prepareCreate(tone("restrained"));
  assert.equal(proposal.action, "update");
  assert.equal(proposal.current?.value, "direct", "the confirmation shows what is replaced");
  assert.equal(proposal.next?.value, "restrained");
  assert.deepEqual((await store.listPreferences()).map(({ value }) => value), ["direct"], "nothing changes before it");
  await proposals.execute(proposal.id);
  assert.deepEqual((await store.listPreferences()).map(({ id, value }) => [id, value]), [[first!.id, "restrained"]]);
});

test("the same value again is refused in plain words", async () => {
  const { proposals, save } = await world();
  await save(tone("direct"));
  await assert.rejects(proposals.prepareCreate(tone("direct")), /已经有一条相同的偏好/u);
});

test("a rule for one career target stays separate from the general one", async () => {
  const { store, save } = await world();
  await save(tone("direct"));
  await save(tone("restrained", { kind: "resume", targetFingerprint: "a".repeat(64) }));
  assert.equal((await store.listPreferences()).length, 2);
});

test("a disabled rule is not silently replaced", async () => {
  const { store, proposals, save } = await world();
  const first = await save(tone("direct"));
  await proposals.execute((await proposals.prepareDisable(first!.id)).id);
  await save(tone("restrained"));
  assert.deepEqual((await store.listAll()).map(({ status, value }) => `${status} ${value}`).sort(),
    ["active restrained", "disabled direct"]);
});

test("a rule cannot be switched on, or changed, into a second value of a rule in use", async () => {
  const { store, proposals, save } = await world();
  const first = await save(tone("direct"));
  await proposals.execute((await proposals.prepareDisable(first!.id)).id);
  const second = await save(tone("restrained"));
  await assert.rejects(proposals.prepareEnable(first!.id), /这条规则已经在用另一个值/u);

  const special = await save(tone("direct", { kind: "resume", targetFingerprint: "a".repeat(64) }));
  await assert.rejects(proposals.prepareUpdate(special!.id, tone("direct")), /这条规则已经在用另一个值/u);

  await proposals.execute((await proposals.prepareDisable(second!.id)).id);
  await proposals.execute((await proposals.prepareEnable(first!.id)).id);
  assert.deepEqual((await store.listPreferences()).map(({ value, scope }) => [value, scope.kind]).sort(),
    [["direct", "global"], ["direct", "resume"]]);
});
