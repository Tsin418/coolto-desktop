import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const { getNodeModuleFileMatcher } = require("../node_modules/app-builder-lib/out/fileMatcher.js");
const { load } = require("js-yaml");
const { missingFromTree } = await import(
  new URL("../scripts/support/packaged-runtime-modules.mjs", import.meta.url).href) as {
  missingFromTree(tree: string, options: { modules: string[]; canvas?: string }): Promise<string[]>;
};

test("each macOS app keeps the canvas package of its own processor and leaves out the other one", async () => {
  const config = load(await readFile("electron-builder.yml", "utf8")) as { files: string[]; mac: { files: string[] } };
  for (const [arch, other] of [["x64", "arm64"], ["arm64", "x64"]] as const) {
    const app = resolve("/app");
    const matcher = getNodeModuleFileMatcher(app, resolve("/out"), (text: string) => text.replaceAll("${arch}", arch),
      config.mac, { config, debugLogger: { isEnabled: false } });
    const keeps = matcher.createFilter();
    const kept = (name: string) => keeps(join(app, "node_modules", "@napi-rs", name, "skia.node"), { isDirectory: () => false });
    assert.equal(kept(`canvas-darwin-${arch}`), true, arch);
    assert.equal(kept(`canvas-darwin-${other}`), false, other);
    assert.equal(kept("canvas"), true);
  }
});

test("the packaged check reports the native file of the app's processor when it is not there", async (context) => {
  const empty = await mkdtemp(join(tmpdir(), "coolto-no-native-"));
  context.after(() => rm(empty, { recursive: true, force: true }));
  const missing = await missingFromTree(empty, { modules: ["mammoth"], canvas: "darwin-x64" });
  assert.ok(missing.includes("@napi-rs/canvas-darwin-x64/skia.darwin-x64.node"), missing.join("\n"));
});
