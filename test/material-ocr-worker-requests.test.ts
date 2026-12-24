import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";

// The built worker with a stand-in for Electron's parent port and a clock that stands still.
const HOST = `
const now = Date.now();
Date.now = () => now;
let listener;
const sent = [];
process.parentPort = { postMessage: (message) => sent.push(message), on: (_event, value) => { listener = value; } };
require(process.argv[2]);
const request = (jobId, deadline, extra = {}) => ({ jobId, materialId: "m", contentHash: "a".repeat(64), contentVersion: 1,
  mediaKind: "png", generation: 1, bytes: new Uint8Array([0x89, 0x50]), deadlineAt: new Date(deadline).toISOString(), ...extra });
listener({ data: request("just-over", now + 600_001) });
listener({ data: request("far-over", now + 700_000) });
listener({ data: request("unknown-field", now + 1_000, { extra: true }) });
setTimeout(() => { process.stdout.write(JSON.stringify(sent)); process.exit(0); }, 500);
`;

interface Reply { jobId: string; generation?: number; stage?: string; error?: string }

test("a deadline a millisecond past the limit is taken, and a refused request is answered under its own id", () => {
  mkdirSync("out", { recursive: true });
  const directory = mkdtempSync(resolve("out", "ocr-request-test-"));
  try {
    const worker = join(directory, "material-ocr-worker.cjs");
    const host = join(directory, "host.cjs");
    const built = spawnSync(process.execPath, ["scripts/build-material-ocr-worker.mjs", worker], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    writeFileSync(host, HOST);
    const ran = spawnSync(process.execPath, [host, worker], { encoding: "utf8" });
    assert.equal(ran.status, 0, ran.stderr);
    const replies = (JSON.parse(ran.stdout) as Reply[]).filter((reply) => reply.jobId !== "__boot");
    const of = (jobId: string): Reply[] => replies.filter((reply) => reply.jobId === jobId);

    // Taken: it gets as far as reading the picture, whose bytes are too short to be one.
    assert.equal(of("just-over")[0]?.stage, "picture");
    assert.match(of("just-over").at(-1)?.error ?? "", /图片尺寸/u);
    for (const refused of ["far-over", "unknown-field"]) {
      assert.deepEqual(of(refused), [{ jobId: refused, generation: 1, error: "OCR worker request rejected" }]);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
