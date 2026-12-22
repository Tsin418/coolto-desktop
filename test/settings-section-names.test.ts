import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// The question of the first close sent the user to "设置 → 个人档案", a section that does not exist.
const nav = readFileSync("src/desktop/renderer/src/components/SettingsDialogNav.vue", "utf8");
const sections = [...nav.matchAll(/label: "([^"]+)"/gu)].map((match) => match[1]!);
const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((name) => /\.(?:ts|vue)$/u.test(name)).map((name) => readFileSync(join("src", name), "utf8"));

/** The section that follows "设置 → " in a text, up to the closing mark of the quotation. */
const named = (pattern: RegExp) => [...new Set(files.flatMap((text) =>
  [...text.matchAll(pattern)].map((match) => match[1]!.trim())))];

test("every text that sends the user to a settings section names one that exists", () => {
  assert.ok(sections.length >= 5);
  const found = named(/设置 ?→ ?([^”」→"`$]+?)(?: ?→[^”」]*)?[”」]/gu);
  assert.ok(found.includes("AI 接口"));
  assert.deepEqual(found.filter((name) => !sections.includes(name)), []);
});

test("the close question names the section in English as the settings do", () => {
  const catalog = files.map((text) => /"个人信息": "([^"]+)"/u.exec(text)?.[1]).find(Boolean);
  const host = readFileSync("src/desktop/main/host-language.ts", "utf8");
  assert.ok(host.includes(`change it under Settings → ${catalog}.`));
});
