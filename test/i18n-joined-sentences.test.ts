import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { joinSentences, setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";

test("two sentences get a space in English and none in Chinese", () => {
  const two = () => joinSentences(translate("版面已重新排过。"), "", translate("版面已重新排过。"));
  assert.equal(two(), "版面已重新排过。版面已重新排过。");
  setLocale("en-US");
  try { assert.equal(two(), "The layout was improved. The layout was improved."); } finally { setLocale("zh-CN"); }
});

/** How two translated sentences have been glued together before ("stronger.Some"). */
const GLUED = [
  /\}\}(?:<template[^>]*>)?\{\{\s*\$tf?\(/u,
  /(?:translate(?:Format)?|\$tf?)\((?:[^()]|\([^()]*\))*\)\s*\+\s*(?:note\b|translate|\$tf?\()/u,
];
/** These begin their second part with a comma or a separator of their own. */
const ALLOWED = new Set(["resume-progress-label.ts"]);

test("no page puts one translated sentence straight after another", () => {
  const root = join(process.cwd(), "src/desktop/renderer/src");
  const glued = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(?:vue|ts)$/u.test(file) && !file.startsWith("i18n") && !ALLOWED.has(file.split(/[\\/]/u).at(-1)!))
    .filter((file) => GLUED.some((pattern) => pattern.test(readFileSync(join(root, file), "utf8"))));
  assert.deepEqual(glued, [], "use joinSentences()");
});
