import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import { assertOwnedSyncDirectory } from "../src/desktop/main/sync/sync-directory.js";

test("sync destruction validates account containment and protects the root", () => {
  const root = join("coolto", "sync");
  const account = join(root, "account-a");
  assert.doesNotThrow(() => assertOwnedSyncDirectory(root, account));
  assert.throws(() => assertOwnedSyncDirectory(root, root), /根目录/u);
  assert.throws(() => assertOwnedSyncDirectory(root, join("coolto", "other")), /根目录之外/u);
  assert.throws(() => assertOwnedSyncDirectory(root, join(root, "account-a", "..", "..", "other")), /根目录之外/u);
});
