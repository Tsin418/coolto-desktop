import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import test from "node:test";

// Coolto used to be a client of a paid hosted service. That service is gone: nothing in this
// build may offer its payment, its sign-in or its forms, or keep a path to them alive.
const SOURCE = join(process.cwd(), "src");
const RENDERER = join(SOURCE, "desktop/renderer");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = files(SOURCE).filter((path) => /\.(?:ts|vue|css|html)$/u.test(path));

test("no payment, credit or private form of the old service is left", () => {
  const leftovers = /ifdian|afdian|larksuite\.com|credit\.coolto|checkout:|auth:credits|auth:email-code|getCredits|insufficient-credits/u;
  const offenders = sources
    .filter((path) => leftovers.test(readFileSync(path, "utf8")))
    .map((path) => relative(SOURCE, path).replaceAll("\\", "/"));
  assert.deepEqual(offenders, []);
});

test("feedback goes to the public issue list of this project", () => {
  const { bugs } = JSON.parse(readFileSync("package.json", "utf8")) as { bugs: { url: string } };
  const settings = readFileSync(join(RENDERER, "src/components/SettingsDialog.vue"), "utf8");
  assert.ok(settings.includes(`"${bugs.url}"`));
});

test("every component can be reached from a window of the app", () => {
  const known = new Set(sources);
  const resolveImport = (from: string, specifier: string): string | undefined => {
    const path = specifier.startsWith("/src/")
      ? join(RENDERER, specifier)
      : resolve(dirname(from), specifier);
    return [path, path.replace(/\.js$/u, ".ts"), `${path}.ts`, `${path}.vue`]
      .find((candidate) => known.has(candidate));
  };
  const reached = new Set(sources.filter((path) => path.endsWith(".html")));
  for (const path of reached) {
    const text = readFileSync(path, "utf8");
    for (const [, specifier] of text.matchAll(/(?:from\s+|import\s*\(?\s*|src=)["']((?:\.|\/src\/)[^"']+)["']/gu)) {
      const target = resolveImport(path, specifier!);
      if (target) reached.add(target);
    }
  }
  const components = sources.filter((path) => path.endsWith(".vue"));
  assert.ok(components.filter((path) => reached.has(path)).length > 100);
  assert.deepEqual(components.filter((path) => !reached.has(path))
    .map((path) => relative(RENDERER, path).replaceAll("\\", "/")), []);
});
