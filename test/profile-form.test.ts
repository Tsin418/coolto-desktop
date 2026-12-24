import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import type { UserProfile } from "../src/api/types.js";
import {
  profileContactChanges,
  profileContactFields,
  profileChanges,
  profileDraft,
  profileFormErrors,
} from "../src/desktop/renderer/src/profile/profile-form.js";
import {
  profileCareerStageLabel,
  profileDefaultLabel,
} from "../src/profile/profile-defaults.js";

const complete = {
  fullName: "Alice Chen", phone: "+852 1234 5678", contactEmail: "alice@example.test",
  location: "Hong Kong", linkedinUrl: "https://www.linkedin.com/in/alice",
  githubUrl: "https://github.com/alice", personalWebsite: "https://alice.example.test",
  currentTitle: "", currentCompany: "", yearsOfExperience: "", careerStage: "",
  preferredLanguage: "zh-CN", resumeStyle: "standard", careerTargets: [],
  jobTypes: [], workMode: "", expectedSalary: "", availability: "", certificates: "", languages: "",
  resumeBulletStyle: "", resumeAvoidTerms: "",
};

test("Profile form requires resume contact fields and validates contact URL formats", () => {
  assert.deepEqual(
    profileFormErrors({ ...complete, fullName: " ", contactEmail: "not-an-email" }),
    { fullName: "此项为必填项", contactEmail: "简历联系邮箱格式无效" },
  );
  assert.deepEqual(
    profileFormErrors({ ...complete, contactEmail: "alice@invalid" }),
    { contactEmail: "简历联系邮箱格式无效" },
  );
  assert.deepEqual(
    profileFormErrors({ ...complete, githubUrl: "http://github.com/alice" }),
    { githubUrl: "网址必须是完整 https:// URL" },
  );
});

test("Profile form keeps blank optional fields null and emits only changed fields", () => {
  const before = profileDraft({ ...profile(), location: "Hong Kong" });
  const after = { ...before, location: " ", phone: "+852 8765 4321" };
  assert.deepEqual(profileContactFields(after).location, null);
  assert.deepEqual(profileContactChanges(before, after), {
    phone: "+852 8765 4321", location: null,
  });
});

test("Profile keeps unknown legacy defaults readable without treating them as new writes", () => {
  assert.equal(profileCareerStageLabel("legacy_stage"), "未识别");
  assert.equal(profileDefaultLabel("language", "legacy-locale"), "未识别");
  assert.equal(profileDefaultLabel("resumeStyle", "legacy-style"), "未识别");
  assert.equal(profileCareerStageLabel("early_career"), "early_career");
});

test("Profile legacy arrays become stable compatibility targets per role and edits allocate opaque identity", () => {
  const { careerTargets: _targets, ...legacyProfileBase } = profile();
  const legacyProfile = {
    ...legacyProfileBase,
    targetRoles: ["工程师", "产品经理"], targetIndustries: ["互联网"], targetLocations: ["香港"],
  };
  const first = profileDraft(legacyProfile);
  const second = profileDraft(legacyProfile);
  assert.equal(first.careerTargets.length, 2);
  assert.ok(first.careerTargets.every((target) => target.idKind === "legacy_compatibility"));
  assert.deepEqual(first.careerTargets.map((target) => target.role), ["产品经理", "工程师"]);
  const edited = {
    ...first,
    careerTargets: [{ ...first.careerTargets[0]!, role: "高级产品经理" }, first.careerTargets[1]!],
  };
  const changes = profileChanges(first, edited);
  assert.equal(changes.careerTargets?.[0]?.idKind, "opaque");
  assert.notEqual(changes.careerTargets?.[0]?.id, first.careerTargets[0]?.id);
});

test("a phone without a number is named; international formats are fine", () => {
  const draft = { ...profileDraft(profile()), phone: "abc" };
  assert.equal(profileFormErrors(draft).phone, "请填写有效的电话号码");
  for (const phone of ["+49 (0)151 2345-6789 ext. 12", "+852 8765 4321", "010-12345678转8"]) {
    assert.equal(profileFormErrors({ ...draft, phone }).phone, undefined, phone);
  }
});

// The browser's own check refused "linkedin.com/in/alice" before the form could complete it.
test("a link without https:// is completed, and the browser's own check does not get in the way", async () => {
  const draft = { ...profileDraft(profile()), linkedinUrl: "linkedin.com/in/alice" };
  assert.deepEqual(profileFormErrors(draft), {});
  assert.equal(profileContactFields(draft).linkedinUrl, "https://linkedin.com/in/alice");
  const form = await readFile("src/desktop/renderer/src/profile/ProfileForm.vue", "utf8");
  assert.match(form, /<form [^>]*novalidate/u);
});

function profile(): UserProfile {
  const { workMode: _mode, resumeBulletStyle: _bullets, jobTypes: _types, certificates: _certificates,
    languages: _languages, resumeAvoidTerms: _avoid, ...filled } = complete;
  return {
    ...filled, email: "sign-in@example.test", currentTitle: null, currentCompany: null,
    yearsOfExperience: null, careerStage: null, targetRoles: [], targetIndustries: [],
    targetLocations: [], careerTargets: [], preferredLanguage: "zh-CN", resumeStyle: null,
  };
}
