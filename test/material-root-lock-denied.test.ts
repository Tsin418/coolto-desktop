import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { withMaterialRootLock } from "../src/material/material-root-lock.js";

// Windows reports a folder that may not be created (an ACL left by another account
// or an elevated install) as EPERM, the same code a delete-pending lock gives. The
// lock must still give up at its deadline instead of retrying forever.
test("a lock folder the user may not create fails at the deadline instead of spinning", {
  skip: process.platform !== "win32" && "Windows ACLs only",
  timeout: 20_000,
}, async () => {
  const base = await mkdtemp(join(tmpdir(), "coolto-lock-denied-"));
  const parent = join(base, "materials-parent");
  await mkdir(parent);
  const user = userInfo().username;
  execFileSync("icacls", [parent, "/deny", `${user}:(AD)`], { stdio: "ignore" });
  try {
    await assert.rejects(mkdir(join(parent, "probe")), { code: "EPERM" }, "fixture must deny mkdir");
    let ran = false;
    const started = Date.now();
    const outcome = withMaterialRootLock(join(parent, ".root.material.lock"), async () => {
      ran = true;
    }, 300).then(() => "resolved", (error: NodeJS.ErrnoException) => error.code ?? error.message);
    const hung = new Promise((resolve) => setTimeout(() => resolve("still pending"), 5_000).unref());
    assert.equal(await Promise.race([outcome, hung]), "EPERM");
    assert.ok(Date.now() - started < 3_000, "must give up near its 300 ms deadline");
    assert.equal(ran, false);
  } finally {
    execFileSync("icacls", [parent, "/remove:d", user], { stdio: "ignore" });
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
});
