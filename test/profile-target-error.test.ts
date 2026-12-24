import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { profileDraft, profileFormErrors } from "../src/desktop/renderer/src/profile/profile-form.js";

test("a wrong career target is explained in the language of the interface", () => {
  const target = { idKind: "opaque" as const, role: "产品经理", industries: "", locations: "", isPrimary: false };
  const draft = { ...profileDraft({} as never), careerTargets: [{ ...target, id: "1" }, { ...target, id: "2" }] };
  const message = profileFormErrors(draft).careerTargets!;
  setLocale("en-US");
  try { assert.match(translate(message), /^Career targets cannot be duplicated/u); } finally { setLocale("zh-CN"); }
  const editor = readFileSync(
    new URL("../src/desktop/renderer/src/components/ProfileTargetEditor.vue", import.meta.url), "utf8");
  assert.match(editor, /role="alert">\{\{ \$t\(error\) \}\}/u, "the editor printed the Chinese text as it came");
});

// A city taken over from an old preference makes a direction without a role.
test("a direction that names a place but no role asks for the role", () => {
  const editor = readFileSync(
    new URL("../src/desktop/renderer/src/components/ProfileTargetEditor.vue", import.meta.url), "utf8");
  assert.match(editor, /v-if="!target\.role\.trim\(\) && \(target\.locations\.trim\(\) \|\| target\.industries\.trim\(\)\)"[\s\S]{0,120}还没填目标岗位/u);
});
