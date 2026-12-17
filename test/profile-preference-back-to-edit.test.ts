import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import type { DesktopApi, ProfileContactView, ProfileWriteProposal } from "../src/desktop/shared/types.js";
import { useProfileDialog } from "../src/desktop/renderer/src/profile/use-profile-dialog.js";

// The preference composable uses bundler resolution (@desktop/*, extensionless
// imports); a non-literal specifier keeps it out of the Node tsc program.
const preferenceModule = "../src/desktop/renderer/src/preference/use-preference-dialog.js";
const { usePreferenceDialog } = (await import(preferenceModule)) as {
  usePreferenceDialog(api: DesktopApi): {
    draft: { value: Record<string, string> | undefined };
    editingId: { value: string | undefined };
    proposal: { value: unknown };
    beginCreate(): void;
    prepare(): Promise<void>;
    backToEdit(): void;
  };
};

async function source(name: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${name}`, import.meta.url), "utf8");
}

function profileApi(): DesktopApi {
  const profile = {
    fullName: "Alice", phone: "+852 1234 5678", contactEmail: "alice@example.test",
    location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null, email: null,
    currentTitle: null, currentCompany: null, yearsOfExperience: null, careerStage: null,
    targetRoles: [], targetIndustries: [], targetLocations: [], careerTargets: [],
    preferredLanguage: "zh-CN", resumeStyle: null, entityVersion: 1,
    updatedAt: "2026-08-03T00:00:00Z", syncStatus: "clean",
  } satisfies ProfileContactView;
  const proposal: ProfileWriteProposal = {
    id: "profile-manual", kind: "manual", current: structuredClone(profile),
    next: structuredClone(profile), syncStatus: "clean", preparedAt: "2026-08-03T00:00:00Z",
  };
  return { profile: {
    get: async () => profile,
    prepareUpdate: async () => proposal,
  } } as unknown as DesktopApi;
}

test("Profile: Back to edit leaves the review step with the user's edits intact", async () => {
  const dialog = useProfileDialog(profileApi());
  await dialog.load();
  dialog.beginEdit();
  dialog.draft.value = { ...dialog.draft.value!, phone: "+852 8765 4321", fullName: "Alice Chen" };
  await dialog.prepare();
  assert.ok(dialog.proposal.value, "the review step was not reached");
  dialog.backToEdit();
  assert.equal(dialog.proposal.value, undefined, "still on the review step");
  assert.equal(dialog.editing.value, true, "returned to the read-only view instead of the form");
  assert.equal(dialog.draft.value?.phone, "+852 8765 4321", "edits were discarded");
  assert.equal(dialog.draft.value?.fullName, "Alice Chen");
  // The kept edits still count as changes, so the user can review them again.
  await dialog.prepare();
  assert.ok(dialog.proposal.value, "the kept edits were no longer seen as changes");
});

test("Preference: Back to edit leaves the review step with the draft intact", async () => {
  const api = { preferences: { prepareCreate: async () => ({ id: "w1", explanation: "x" }) } };
  const dialog = usePreferenceDialog(api as unknown as DesktopApi);
  dialog.beginCreate();
  dialog.draft.value = { ...dialog.draft.value!, value: "direct", priority: "70" };
  await dialog.prepare();
  assert.ok(dialog.proposal.value, "the review step was not reached");
  const before = JSON.stringify(dialog.draft.value);
  dialog.backToEdit();
  assert.equal(dialog.proposal.value, undefined, "still on the review step");
  assert.equal(JSON.stringify(dialog.draft.value), before, "the draft was dropped");
  assert.equal(dialog.editingId.value, undefined);
});

test("Back to edit buttons call backToEdit while Cancel still discards", async () => {
  for (const name of ["components/ProfileDialog.vue", "components/PreferenceDialog.vue"]) {
    const dialog = await source(name);
    const back = dialog.match(/<button[^>]*>\{\{ \$t\('返回修改'\) \}\}<\/button>/u)?.[0];
    assert.ok(back, `${name} has no Back to edit button`);
    assert.match(back, /@click="state\.backToEdit"/u, `${name} Back to edit discards the edits`);
    const cancel = dialog.match(/<button[^>]*>\{\{ \$t\('取消'\) \}\}<\/button>/u)?.[0];
    assert.match(cancel ?? "", /@click="state\.cancelEdit"/u, `${name} Cancel no longer discards`);
  }
});
