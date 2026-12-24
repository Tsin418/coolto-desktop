import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const i18nRoot = join(process.cwd(), "src/desktop/renderer/src/i18n");

/**
 * Entries nothing writes literally any more: sentences the host builds with numbers in them, and
 * the words of records an earlier version saved, which still have to read in English.
 */
const KEPT = JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/i18n-kept-for-records.json"), "utf8")) as
  Record<string, string[]>;
/** Outcome words that are put behind the name of a browser action. */
const ENDINGS = ["已完成", "部分完成", "被阻止", "结果待确认", "失败"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "i18n" ? [] : sources(path);
    return /\.(vue|ts|html)$/u.test(name) ? [readFileSync(path, "utf8")] : [];
  });
}

const code = sources(join(process.cwd(), "src"))
  .map((text) => text.replace(/["`]\s*\+\s*["`]/gu, "").replace(/\\n/gu, "\n").replace(/\\(["'])/gu, "$1"))
  .join("\u0000");

function used(key: string): boolean {
  if (code.includes(key)) return true;
  // With a token or a quoted name, the fixed parts around it are what the code writes.
  if (/\{\w+\}|[“”「」]/u.test(key) &&
      key.split(/\{\w+\}|[“”「」]/u).filter((part) => part.trim().length > 1).every((part) => code.includes(part.trim()))) return true;
  const ending = ENDINGS.find((value) => key.endsWith(value));
  return Boolean(ending && code.includes(key.slice(0, -ending.length)));
}

test("no new catalog entry is left without a place that shows it", async () => {
  const unused: string[] = [];
  const stale = new Set(Object.entries(KEPT).flatMap(([file, keys]) => keys.map((key) => `${file} ${key}`)));
  for (const file of readdirSync(i18nRoot).filter((name) => /^catalog-.*\.ts$/u.test(name))) {
    const module = await import(pathToFileURL(join(i18nRoot, file)).href) as Record<string, Record<string, string>>;
    for (const key of Object.values(module).flatMap((record) => Object.keys(record))) {
      if (used(key)) continue;
      if (!stale.delete(`${file} ${key}`)) unused.push(`${file} ${key}`);
    }
  }
  assert.deepEqual(unused, [], "delete these entries, or show them");
  assert.deepEqual([...stale], [], "these are used again or gone: take them out of the list");
});
