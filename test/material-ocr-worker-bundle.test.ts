import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";

// The OCR worker is bundled apart from the app (scripts/build-material-ocr-worker.mjs) and starts
// in its own process. Tests of its sources pass even when the built file cannot load.
test("the built OCR worker loads, and holds none of the Agent's code", () => {
  mkdirSync("out", { recursive: true });
  const directory = mkdtempSync(resolve("out", "ocr-worker-test-"));
  const worker = join(directory, "material-ocr-worker.cjs");
  try {
    const built = spawnSync(process.execPath, ["scripts/build-material-ocr-worker.mjs", worker], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    assert.doesNotMatch(built.stderr, /empty-import-meta/u);
    const loaded = spawnSync(process.execPath, [worker], { encoding: "utf8" });
    assert.equal(loaded.status, 0, loaded.stderr);
    const source = readFileSync(worker, "utf8");
    assert.ok(source.length < 65_536, "the hardened release check allows 64 KB for this unprotected file");
    assert.doesNotMatch(source, /你是 Coolto/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
