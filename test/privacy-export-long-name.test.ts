import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { DataExportService } from "../src/desktop/main/privacy/data-export-service.js";

// Windows (255 UTF-16 units) and macOS (255 UTF-8 bytes) both allow a 220-character
// name, and the save dialog accepts it. The temporary file beside it must not be longer.
test("exports to a long file name the save dialog accepted", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-export-name-"));
  try {
    const name = `${"a".repeat(215)}.json`;
    await writeFile(join(root, name), "probe");
    await rm(join(root, name));
    const service = new DataExportService(
      { exportSnapshot: async () => null } as never,
      { read: async () => ({ payload: {}, hasPending: false }) } as never,
      { choosePath: async () => join(root, name) },
      () => ({ ownerId: "owner", apiBaseUrl: "local://desktop", scopeDigest: "digest" }),
    );
    const result = await service.export({
      includeConversations: false,
      includeDrafts: false,
      includeTasks: false, includeFiles: false,
      includeCloudAssets: false,
      passphrase: "correct horse battery staple",
    } as never);
    assert.equal(result.status, "exported");
    assert.deepEqual(await readdir(root), [name], "only the export is left, no temporary file");
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});
