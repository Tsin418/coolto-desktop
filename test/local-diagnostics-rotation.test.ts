import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import {
  configureLocalDiagnostics,
  flushLocalDiagnostics,
  localDiagnosticsLogPath,
  recordLocalDiagnostic,
} from "../src/diagnostics/local-event-log.js";

/** events.jsonl rolls over once it reaches 1 MiB, keeping one previous file. */
const LOG_CAP_BYTES = 1024 * 1024;

async function fullLog(root: string, fill: string): Promise<string> {
  configureLocalDiagnostics(root);
  const path = localDiagnosticsLogPath()!;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${fill.repeat(LOG_CAP_BYTES)}\n`);
  return path;
}

test("a full events.jsonl rolls over to events.1.jsonl and only one previous file is kept", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-diag-rotate-"));
  try {
    const path = await fullLog(root, "x");
    const previous = join(dirname(path), "events.1.jsonl");
    recordLocalDiagnostic({ action: "app_start", phase: "success" });
    await flushLocalDiagnostics();
    const current = await readFile(path, "utf8");
    assert.equal(current.trim().split("\n").length, 1);
    assert.match(current, /"action":"app_start"/u);
    assert.equal((await stat(previous)).size, LOG_CAP_BYTES + 1);

    await writeFile(path, `${"y".repeat(LOG_CAP_BYTES)}\n`);
    recordLocalDiagnostic({ action: "jd_import", phase: "success" });
    await flushLocalDiagnostics();
    assert.equal((await readFile(previous, "utf8")).charAt(0), "y");
    assert.match(await readFile(path, "utf8"), /^\{.*"action":"jd_import".*\}\n$/u);
    assert.deepEqual((await readdir(dirname(path))).sort(), ["events.1.jsonl", "events.jsonl"]);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a rollover that keeps failing never throws and still records the event", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-diag-rotate-fail-"));
  try {
    const path = await fullLog(root, "z");
    // A directory in the way makes the rename fail on every platform (EISDIR / EPERM).
    await mkdir(join(dirname(path), "events.1.jsonl", "blocked"), { recursive: true });
    assert.doesNotThrow(() => recordLocalDiagnostic({ action: "app_start", phase: "success" }));
    await flushLocalDiagnostics();
    assert.match(await readFile(path, "utf8"), /"action":"app_start"/u);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});
