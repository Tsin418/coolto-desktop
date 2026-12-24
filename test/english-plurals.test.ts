import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { setLocale, translateFormat } from "../src/desktop/renderer/src/i18n/locale.js";

test("one thing is not counted as many", () => {
  setLocale("en-US");
  try {
    assert.equal(translateFormat("{count} 次投递", { count: 1 }), "1 application");
    assert.equal(translateFormat("{count} 次投递", { count: 0 }), "0 applications");
    assert.equal(translateFormat("{count} 份关联简历", { count: "1" }), "1 linked resume");
    assert.equal(translateFormat("把 {days} 天以上没动静的 {count} 个都标为无回应", {
      days: 2, count: 1,
    }), "Mark 1 application quiet for 2 days as no response");
  } finally {
    setLocale("zh-CN");
  }
  assert.equal(translateFormat("{count} 次投递", { count: 1 }), "1 次投递");
});

test("every English text that counts something has a form for one", async () => {
  const dir = join(process.cwd(), "src/desktop/renderer/src/i18n");
  const bad: string[] = [];
  for (const name of readdirSync(dir).filter((file) => file.startsWith("catalog-"))) {
    const module = await import(pathToFileURL(join(dir, name)).href) as Record<string, Record<string, string>>;
    for (const english of Object.values(module).flatMap((catalog) => Object.values(catalog))) {
      // "{count} direct mail connections": a number and, within three words, a plural.
      if (/\{(?:count|total|\w*s)\} (?!of the )(?:[\w-]+ ){0,2}(?!status)[a-z-]+s\b/u.test(english.replace(/(?:than|least|most) \{\w+\}/gu, "")) // A limit is never one.
        && !/^\{total\} items/u.test(english)) bad.push(`${name}: ${english}`);
    }
  }
  assert.deepEqual(bad, []);
});
