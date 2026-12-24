import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { UserProfile } from "../src/api/types.js";
import {
  onOpenProfileDialog,
  openProfileDialog,
  type ProfileDialogRequest,
} from "../src/desktop/renderer/src/profile/open-profile-dialog.js";
import {
  profileContactFields,
  profileDraft,
  profileFormErrors,
} from "../src/desktop/renderer/src/profile/profile-form.js";
import {
  careerStageText,
  languageText,
  missingResumeFields,
  profileCareerDiffs,
  resumeStyleText,
} from "../src/desktop/renderer/src/profile/profile-text.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";

const profile: UserProfile = {
  fullName: "王小明", email: null, contactEmail: "me@example.test", phone: null,
  location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null,
  currentTitle: null, currentCompany: null, yearsOfExperience: null, careerStage: "early_career",
  targetRoles: [], targetIndustries: [], targetLocations: [], careerTargets: [],
  preferredLanguage: "zh-CN", resumeStyle: "restrained", updatedAt: null,
} as unknown as UserProfile;

test("a link typed without https:// is completed instead of refused", () => {
  const draft = {
    ...profileDraft({ ...profile, phone: "+852 9123 4567" }),
    githubUrl: "github.com/xiaoming", linkedinUrl: " www.linkedin.com/in/x-m ", personalWebsite: "小明.example/作品",
  };
  assert.deepEqual(profileFormErrors(draft), {});
  const saved = profileContactFields(draft);
  assert.equal(saved.githubUrl, "https://github.com/xiaoming");
  assert.equal(saved.linkedinUrl, "https://www.linkedin.com/in/x-m");
  assert.equal(saved.personalWebsite, "https://小明.example/作品");
});

test("what is not an address, or is an insecure one, is still refused at its own field", () => {
  const draft = { ...profileDraft({ ...profile, phone: "+852 9123 4567" }), githubUrl: "github.com/x", personalWebsite: "my site" };
  assert.deepEqual(Object.keys(profileFormErrors(draft)), ["personalWebsite"]);
  assert.deepEqual(Object.keys(profileFormErrors({ ...draft, personalWebsite: "", linkedinUrl: "http://a.example" })), ["linkedinUrl"]);
});

test("the dialog names the contact fields a resume still needs", () => {
  assert.deepEqual(missingResumeFields(profile).map((field) => field.key), ["phone"]);
  assert.deepEqual(missingResumeFields({ ...profile, fullName: " ", contactEmail: null }).map((field) => field.key),
    ["fullName", "phone", "contactEmail"]);
  assert.deepEqual(missingResumeFields({ ...profile, phone: "+1 (415) 555-0100" }), []);
});

test("stored codes are shown in words, in both languages", () => {
  const texts = () => [careerStageText("early_career"), languageText("en-US"), resumeStyleText("restrained")];
  assert.deepEqual(texts(), ["初级", "英文", "克制"]);
  assert.equal(careerStageText("legacy_stage"), "未识别");
  assert.equal(careerStageText(null), "未设置");
  assert.deepEqual(profileCareerDiffs(profile, { ...profile, careerStage: "senior", resumeStyle: "direct" }), [
    { key: "职业阶段", before: "初级", after: "资深" },
    { key: "默认风格", before: "克制", after: "直接" },
  ]);
  setLocale("en-US");
  try { assert.deepEqual(texts(), ["Early career", "English", "Restrained"]); } finally { setLocale("zh-CN"); }
});

test("any part of the window can open the dialog at a field, and stops being heard after unsubscribing", () => {
  const seen: ProfileDialogRequest[] = [];
  const stop = onOpenProfileDialog((request) => seen.push(request));
  openProfileDialog({ field: "phone" });
  openProfileDialog();
  stop();
  openProfileDialog({ field: "fullName" });
  assert.deepEqual(seen, [{ field: "phone" }, {}]);
});

test("the dialog acts on the request and the shell passes it on", () => {
  const read = (name: string) => readFileSync(new URL(`../src/desktop/renderer/src/${name}`, import.meta.url), "utf8");
  assert.match(read("App.vue"), /<ProfileDialog[^>]*:request="profileRequest"/u);
  const dialog = read("components/ProfileDialog.vue");
  assert.match(dialog, /if \(props\.request\?\.field\) form\.value\?\.focusField\(props\.request\.field\)/u);
  assert.match(dialog, /:contact-required="Boolean\(request\?\.field\)"/u);
});
