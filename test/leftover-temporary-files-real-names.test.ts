import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";

import { removeLeftoverTemporaryFiles } from "../src/desktop/main/leftover-temporary-files.js";

/** A file of the profile, last written long before this start. */
async function leftBehind(t: TestContext, path: string): Promise<{ root: string; folder: string }> {
  const root = await mkdtemp(join(tmpdir(), "coolto-leftover-names-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const full = join(root, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, "whole encrypted content");
  await utimes(full, new Date(1_000_000), new Date(1_000_000));
  return { root, folder: dirname(full) };
}

// The names are the ones the stores really write: a kill between the write and the rename left the
// whole encrypted draft in the profile for good, and deleting the draft did not remove it.
for (const [what, path] of [
  ["a resume draft, \"<id>.coolto-resume\"", `resume-drafts/scope/${randomUUID()}.coolto-resume.${randomUUID()}.tmp`],
  ["the copy of the identity file", `local-desktop-copy/identity.json.${randomUUID()}.tmp`],
  ["the key of the material library", `materials/repository.key.${randomUUID()}.tmp`],
  ["the followed companies", `job-search/scope/state.coolto.${randomUUID()}.tmp`],
  ["what was written for the jobs", `apply-drafts/scope/drafts.coolto.${randomUUID()}.tmp`],
  ["the counts of model requests", `ai-usage/usage.json.${randomUUID()}.tmp`],
] as const) {
  test(`the temporary file of ${what} left by a kill is removed at the next start`, async (t) => {
    const { root, folder } = await leftBehind(t, path);
    await removeLeftoverTemporaryFiles(root, Date.now());
    assert.deepEqual(await readdir(folder), []);
  });
}

test("a draft, a key and a file of another name next to them stay", async (t) => {
  const id = randomUUID();
  const { root, folder } = await leftBehind(t, `resume-drafts/scope/${id}.coolto-resume`);
  await writeFile(join(folder, "repository.key"), "key");
  await writeFile(join(folder, `notes.coolto-resume.tmp`), "not a name the app writes");
  await removeLeftoverTemporaryFiles(root, Date.now());
  assert.deepEqual((await readdir(folder)).sort(), [`${id}.coolto-resume`, "notes.coolto-resume.tmp", "repository.key"].sort());
});
