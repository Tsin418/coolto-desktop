import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const DIR = join(process.cwd(), "src/desktop/renderer/src/i18n");

test("a Chinese text has one English translation, whichever catalog it is in", async () => {
  // The catalogs are merged, so of two translations one is silently lost.
  const seen = new Map<string, Map<string, string[]>>();
  for (const name of readdirSync(DIR).filter((file) => file.startsWith("catalog-"))) {
    const module = await import(pathToFileURL(join(DIR, name)).href) as Record<string, Record<string, string>>;
    for (const [source, english] of Object.values(module).flatMap((catalog) => Object.entries(catalog))) {
      const translations = seen.get(source) ?? new Map<string, string[]>();
      translations.set(english, [...translations.get(english) ?? [], name]);
      seen.set(source, translations);
    }
  }
  assert.ok(seen.size > 1_000);
  const conflicts = [...seen].filter(([, translations]) => translations.size > 1)
    .map(([source, translations]) => `${source}: ${[...translations].map(([english, files]) => `${english} (${files.join(", ")})`).join(" | ")}`);
  assert.deepEqual(conflicts, []);
});
