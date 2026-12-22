import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { EncryptedMaterialRepository } from "../src/material/material-repository.js";

test("a repository whose background load fails never leaks an unhandled rejection", async () => {
  const base = await mkdtemp(join(tmpdir(), "coolto-material-abandoned-"));
  const blocker = join(base, "not-a-directory");
  await writeFile(blocker, "x");
  const unhandled: unknown[] = [];
  const record = (reason: unknown): void => { unhandled.push(reason); };
  process.on("unhandledRejection", record);
  try {
    const repository = new EncryptedMaterialRepository(join(blocker, "materials"), "owner-a", randomBytes(32));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual(unhandled, []);
    await assert.rejects(repository.list());
  } finally {
    process.off("unhandledRejection", record);
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
});

// The first failure was remembered, so the material library stayed broken until the next start.
test("a repository whose first load failed opens once the cause is gone", async () => {
  const base = await mkdtemp(join(tmpdir(), "coolto-material-retry-"));
  const blocker = join(base, "not-yet-a-directory");
  await writeFile(blocker, "x");
  try {
    const repository = new EncryptedMaterialRepository(join(blocker, "materials"), "owner-a", randomBytes(32));
    await assert.rejects(repository.list());
    await rm(blocker);
    assert.deepEqual(await repository.list(), []);
  } finally {
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
});
