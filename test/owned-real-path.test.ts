import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { resolvesInPlace } from "../src/desktop/main/owned-real-path.js";
import { assertOwnedSyncDirectoryTarget } from "../src/desktop/main/sync/sync-directory.js";

const linkType = process.platform === "win32" ? "junction" : "dir";

async function fixture(): Promise<{ base: string; userData: string; cleanup(): Promise<void> }> {
  const base = await mkdtemp(join(tmpdir(), "coolto-owned-path-"));
  await mkdir(join(base, "real", "userData", "sync", "account-a"), { recursive: true });
  await symlink(join(base, "real"), join(base, "linked"), linkType);
  return {
    base,
    userData: join(base, "linked", "userData"),
    cleanup: () => rm(base, { recursive: true, force: true, maxRetries: 5 }),
  };
}

test("a link above the profile root does not make owned sync folders look foreign", async () => {
  const { userData, cleanup } = await fixture();
  try {
    const syncRoot = join(userData, "sync");
    await assert.doesNotReject(assertOwnedSyncDirectoryTarget(syncRoot, join(syncRoot, "account-a")));
  } finally { await cleanup(); }
});

test("a link inside the profile root is still refused", async () => {
  const { base, userData, cleanup } = await fixture();
  try {
    await mkdir(join(base, "elsewhere", "account-b"), { recursive: true });
    await symlink(join(base, "elsewhere"), join(userData, "linked-sync"), linkType);
    const syncRoot = join(userData, "linked-sync");
    await assert.rejects(assertOwnedSyncDirectoryTarget(syncRoot, join(syncRoot, "account-b")), /链接同步根目录/u);
    await symlink(join(base, "elsewhere", "account-b"), join(userData, "sync", "account-c"), linkType);
    const realSync = join(userData, "sync");
    await assert.rejects(assertOwnedSyncDirectoryTarget(realSync, join(realSync, "account-c")), /链接同步目录/u);
  } finally { await cleanup(); }
});

test("resolvesInPlace compares against the anchor's real location", async () => {
  const { base, userData, cleanup } = await fixture();
  try {
    // realpath 也会展开 Windows 8.3 短名（CI 的 tmpdir 是 C:\Users\RUNNER~1\...）。
    const baseReal = await realpath(base);
    const real = join(baseReal, "real", "userData", "sync");
    assert.equal(await resolvesInPlace(userData, join(userData, "sync"), real), true);
    assert.equal(await resolvesInPlace(userData, join(userData, "sync"), join(baseReal, "real")), false);
  } finally { await cleanup(); }
});
