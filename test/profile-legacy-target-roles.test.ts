import assert from "node:assert/strict";
import test from "node:test";

import {
  legacyToCareerTargets,
  normalizeCareerTargets,
  targetsToLegacy,
} from "../src/profile/career-targets.js";
import {
  toProfileLocalPayload,
  toUserProfile,
} from "../src/desktop/main/profile/profile-sync-mapping.js";

test("legacy target roles become one compatibility target per role", () => {
  const targets = legacyToCareerTargets({
    targetRoles: ["工程师", "产品经理"], targetIndustries: ["互联网"], targetLocations: ["香港"],
  });
  assert.deepEqual(targets.map(({ role, industries, locations }) => ({ role, industries, locations })), [
    { role: "产品经理", industries: ["互联网"], locations: ["香港"] },
    { role: "工程师", industries: ["互联网"], locations: ["香港"] },
  ]);
  assert.ok(targets.every((target) => target.idKind === "legacy_compatibility" && !target.isPrimary));
  assert.equal(new Set(targets.map((target) => target.id)).size, 2);
  assert.deepEqual(normalizeCareerTargets(targets), targets);
  assert.deepEqual(targetsToLegacy(targets), {
    targetRoles: ["产品经理", "工程师"], targetIndustries: ["互联网"], targetLocations: ["香港"],
  });
});

test("legacy arrays without roles still collapse to one target", () => {
  const targets = legacyToCareerTargets({ targetIndustries: ["互联网"], targetLocations: ["香港"] });
  assert.equal(targets.length, 1);
  assert.equal(targets[0]!.role, null);
});

test("the maximum legacy role count still converts within the target limit", () => {
  const roles = Array.from({ length: 20 }, (_, index) => `岗位${String(index).padStart(2, "0")}`);
  const targets = legacyToCareerTargets({ targetRoles: roles });
  assert.equal(targets.length, 20);
  assert.deepEqual(targetsToLegacy(targets).targetRoles, roles);
});

test("legacy-only profile keeps every role on load and save", () => {
  const profile = toUserProfile({
    entityType: "user_profile", entityId: "owner-1", entityVersion: 2, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: "2026-01-01T00:00:00Z",
    payload: {
      fullName: "张三", contactEmail: null, phone: null, location: null, linkedinUrl: null,
      githubUrl: null, personalWebsite: null, currentTitle: null, currentCompany: null,
      yearsOfExperience: null, careerStage: null, preferredLanguage: "zh-CN", resumeStyle: "standard",
      targetRoles: ["产品经理", "数据分析师"], targetIndustries: ["互联网"], targetLocations: ["上海"],
    },
  });
  assert.deepEqual(profile.targetRoles, ["产品经理", "数据分析师"]);
  const saved = toProfileLocalPayload(profile);
  assert.deepEqual(saved.targetRoles, ["产品经理", "数据分析师"]);
  assert.equal((saved.careerTargets as unknown[]).length, 2);
});
