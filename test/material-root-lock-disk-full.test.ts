import assert from "node:assert/strict";
import fs from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { withMaterialRootLock } from "../src/material/material-root-lock.js";

const full = () => Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });

// With a full disk the marker could not be written, and the empty directory stayed behind: the
// next calls then reported a busy lock instead of the full disk, or waited once there was room.
for (const step of ["open", "writeFile", "sync"] as const) {
  test(`a marker that cannot be written (${step}) leaves no lock behind`, async (context) => {
    const root = await mkdtemp(join(tmpdir(), "coolto-material-full-"));
    const lock = join(root, "material.lock");
    const open = fs.promises.open;
    context.mock.method(fs.promises, "open", async (...input: Parameters<typeof open>) => {
      if (step === "open") throw full();
      const handle = await open(...input);
      handle[step] = async () => { throw full(); };
      return handle;
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(withMaterialRootLock(lock, async () => "entered", 1_000), { code: "ENOSPC" });
      assert.deepEqual(await readdir(root), []);
    } finally {
      context.mock.restoreAll();
      syncBuiltinESMExports();
    }
    try {
      const started = Date.now();
      assert.equal(await withMaterialRootLock(lock, async () => "entered", 1_000), "entered");
      assert.ok(Date.now() - started < 1_000);
    } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
  });
}
