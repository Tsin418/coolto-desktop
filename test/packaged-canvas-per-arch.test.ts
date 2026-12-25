import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const { getMainFileMatchers, getNodeModuleFileMatcher } = require("../node_modules/app-builder-lib/out/fileMatcher.js");
const { getConfig } = require("../node_modules/app-builder-lib/out/util/config/config.js");
// The packager writes to the standard output, where the test runner reads the results.
(require("../node_modules/builder-util/out/log.js") as { log: { stream: unknown } }).log.stream = process.stderr;
const { missingFromTree } = await import(
  new URL("../scripts/support/packaged-runtime-modules.mjs", import.meta.url).href) as {
  missingFromTree(tree: string, options: { modules: string[]; canvas?: string }): Promise<string[]>;
};

const PLATFORMS = [["mac", "x64"], ["mac", "arm64"], ["win", "x64"], ["linux", "x64"]] as const;

/** Whether the packager takes a file of the project, asked with the rules as it reads them itself. */
async function packed(platform: (typeof PLATFORMS)[number][0], arch: string) {
  const app = resolve(".");
  const config = await getConfig(app, "electron-builder.yml", null, { value: Promise.resolve({}) });
  const packager = { config, projectDir: app, buildResourcesDir: "build", debugLogger: { isEnabled: false } };
  const expand = (text: string) => text.replaceAll("${arch}", arch);
  const matchers = getMainFileMatchers(app, resolve("out-of-the-way"), expand, config[platform], { info: packager }, join(app, "dist-electron"), false);
  const project = matchers.map((matcher: { createFilter(): Filter }) => matcher.createFilter()) as Filter[];
  const modules = getNodeModuleFileMatcher(app, resolve("out-of-the-way"), expand, config[platform], packager).createFilter() as Filter;
  const file = { isDirectory: () => false };
  return (path: string) => path.startsWith("node_modules/") ? modules(join(app, path), file) : project.some((takes) => takes(join(app, path), file));
}
type Filter = (path: string, stat: { isDirectory(): boolean }) => boolean;

test("no app of any system carries files of the project beside the built ones", async () => {
  for (const [platform, arch] of PLATFORMS) {
    const takes = await packed(platform, arch);
    assert.equal(takes("out/main/index.cjs"), true);
    for (const path of ["src/desktop/main/index.ts", "test/mailbox-watch.test.ts", "local-docs/a.md", "AGENTS.md", ".env"]) {
      assert.equal(takes(path), false, `${platform} ${arch}: ${path}`);
    }
  }
});

test("each macOS app keeps the canvas package of its own processor and leaves out the other one", async () => {
  for (const [arch, other] of [["x64", "arm64"], ["arm64", "x64"]] as const) {
    const takes = await packed("mac", arch);
    assert.equal(takes(`node_modules/@napi-rs/canvas-darwin-${arch}/skia.node`), true, arch);
    assert.equal(takes(`node_modules/@napi-rs/canvas-darwin-${other}/skia.node`), false, other);
    assert.equal(takes(`node_modules/@napi-rs/canvas-darwin-${other}/package.json`), false, other);
    assert.equal(takes("node_modules/@napi-rs/canvas/index.js"), true);
  }
});

test("the packaged check reports the native file of the app's processor when it is not there", async (context) => {
  const empty = await mkdtemp(join(tmpdir(), "coolto-no-native-"));
  context.after(() => rm(empty, { recursive: true, force: true }));
  const missing = await missingFromTree(empty, { modules: ["mammoth"], canvas: "darwin-x64" });
  assert.ok(missing.includes("@napi-rs/canvas-darwin-x64/skia.darwin-x64.node"), missing.join("\n"));
});
