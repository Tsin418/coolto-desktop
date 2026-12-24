import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

interface RuntimeModules {
  runtimeModules(): Promise<string[]>;
  missingFromTree(tree: string, options: { root?: string; modules: string[]; canvas?: string }): Promise<string[]>;
}
const { missingFromTree, runtimeModules } = await import(
  new URL("../scripts/support/packaged-runtime-modules.mjs", import.meta.url).href) as RuntimeModules;

test("the packaged check knows what the main process and the OCR process load", async () => {
  // A new name here is a new package that electron-builder.yml must not leave out.
  assert.deepEqual(await runtimeModules(), [
    "@napi-rs/canvas", "electron-updater", "mammoth", "pdfjs-dist/legacy/build/pdf.mjs",
    "pdfjs-dist/package.json", "tesseract.js", "tesseract.js/src/worker-script/node/index.js",
  ]);
});

test("a package without a module or a licence text is reported", async (context) => {
  const empty = await mkdtemp(join(tmpdir(), "coolto-empty-asar-"));
  context.after(() => rm(empty, { recursive: true, force: true }));
  const missing = await missingFromTree(empty, { modules: ["mammoth"] });
  assert.ok(missing.includes("mammoth (needed by the app)"), missing.join("\n"));
  assert.ok(missing.includes("tesseract.js-core/tesseract-core-relaxedsimd"));
  assert.ok(missing.some((line) => /^vue@[\d.]+: no package\.json with its licence$/u.test(line)));
});

test("nested packages and vendored licence texts are followed", async (context) => {
  const folder = realpathSync(await mkdtemp(join(tmpdir(), "coolto-asar-fixture-")));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const root = join(folder, "installed");
  const tree = join(folder, "app");
  const put = async (top: string, path: string, content: unknown) => {
    await mkdir(dirname(join(top, path)), { recursive: true });
    await writeFile(join(top, path), typeof content === "string" ? content : JSON.stringify(content));
  };
  const outer = { name: "outer", version: "1.0.0", dependencies: { inner: "1" } };
  const inner = { name: "inner", version: "2.0.0" };
  await put(root, "package.json", { dependencies: { outer: "1" } });
  for (const top of [root, tree]) {
    await put(top, "node_modules/outer/package.json", outer);
    await put(top, "node_modules/outer/index.js", "require('inner')");
    await put(top, "node_modules/outer/LICENSE", "MIT");
  }
  await put(root, "node_modules/outer/vendor/LICENSE.md", "BSD");
  await put(root, "node_modules/outer/node_modules/inner/package.json", inner);

  const missing = await missingFromTree(tree, { root, modules: ["outer"] });
  assert.ok(missing.includes("inner (needed by node_modules/outer)"), missing.join("\n"));
  assert.ok(missing.includes("outer@1.0.0: vendor/LICENSE.md"));
  assert.ok(missing.includes("inner@2.0.0: no package.json with its licence"));
  assert.ok(!missing.some((line) => line.startsWith("outer (") || line === "outer@1.0.0: LICENSE"));
});
