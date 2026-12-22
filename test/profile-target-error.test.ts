import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { profileDraft, profileFormErrors } from "../src/desktop/renderer/src/profile/profile-form.js";

test("a wrong career target is explained in the language of the interface", () => {
  const draft = { ...profileDraft({} as never), careerTargets: [
    { id: "1", idKind: "opaque" as const, role: "", industries: "", locations: "", isPrimary: false },
  ] };
  const message = profileFormErrors(draft).careerTargets!;
  setLocale("en-US");
  try { assert.match(translate(message), /^Each career target needs/u); } finally { setLocale("zh-CN"); }
  const editor = readFileSync(
    new URL("../src/desktop/renderer/src/components/ProfileTargetEditor.vue", import.meta.url), "utf8");
  assert.match(editor, /role="alert">\{\{ \$t\(error\) \}\}/u, "the editor printed the Chinese text as it came");
});
