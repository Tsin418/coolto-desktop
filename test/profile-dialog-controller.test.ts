import assert from "node:assert/strict";
import test from "node:test";

import type { DesktopApi, ProfileContactView, ProfileWriteProposal } from "../src/desktop/shared/types.js";
import { useProfileForm } from "../src/desktop/renderer/src/profile/use-profile-form.js";

test("saving is an update, and with two versions it goes on top of the other one", async () => {
  for (const [status, expected] of [
    ["pending", "update"], ["conflict", "reapply"], ["failed", "reapply"],
  ] as const) {
    const calls: string[] = [];
    const form = useProfileForm(api(status, calls));
    await form.load();
    form.set("phone", "+852 8765 4321");
    assert.equal(await form.save(true), true);
    assert.deepEqual(calls, [expected, `execute profile-${expected === "update" ? "manual" : "reapply"}`]);
  }
});

test("taking the other version is shown first and saved only after the user agrees", async () => {
  const calls: string[] = [];
  const form = useProfileForm(api("conflict", calls));
  await form.load();
  await form.showOtherVersion();
  assert.equal(form.otherVersion.value?.kind, "accept_server");
  assert.deepEqual(calls, []);
  await form.takeOtherVersion();
  assert.deepEqual(calls, ["execute profile-accept_server"]);
  assert.equal(form.otherVersion.value, undefined);
});

function api(status: ProfileContactView["syncStatus"], calls: string[]): DesktopApi {
  const profile = {
    fullName: "Alice", phone: "+852 1234 5678", contactEmail: "alice@example.test",
    location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null, email: null,
    currentTitle: null, currentCompany: null, yearsOfExperience: null, careerStage: null,
    targetRoles: [], targetIndustries: [], targetLocations: [], careerTargets: [],
    preferredLanguage: "zh-CN", resumeStyle: null, entityVersion: 1,
    updatedAt: "2026-08-03T00:00:00Z", syncStatus: status,
  } satisfies ProfileContactView;
  const proposal = (kind: ProfileWriteProposal["kind"]): ProfileWriteProposal => ({
    id: `profile-${kind}`, kind, current: structuredClone(profile), next: structuredClone(profile),
    syncStatus: status, preparedAt: "2026-08-03T00:00:00Z",
  });
  return { profile: {
    get: async () => profile,
    prepareUpdate: async () => { calls.push("update"); return proposal("manual"); },
    prepareReapply: async () => { calls.push("reapply"); return proposal("reapply"); },
    prepareAcceptServer: async () => proposal("accept_server"),
    executeProposal: async (id: string) => { calls.push(`execute ${id}`); return profile; },
  } } as unknown as DesktopApi;
}
