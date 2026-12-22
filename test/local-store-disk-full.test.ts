import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { workspaceProblem } from "../src/desktop/main/recovery/workspace-problem.js";
import { initializeLocalSyncSchema } from "../src/desktop/main/sync/local-sync-schema.js";
import { withImmediateTransaction } from "../src/desktop/main/sync/sqlite-transaction.js";

test("a full disk is reported as a full disk, and the next write works again", async () => {
  const folder = await mkdtemp(join(tmpdir(), "coolto-full-"));
  const database = new DatabaseSync(join(folder, "store.sqlite"));
  try {
    initializeLocalSyncSchema(database);
    const pages = (database.prepare("PRAGMA page_count").get() as { page_count: number }).page_count;
    database.exec(`PRAGMA max_page_count = ${pages + 2}`);
    const write = (size: number) => withImmediateTransaction(database, () => {
      database.prepare("INSERT INTO sync_failures (operation_id, error_code, occurred_at) VALUES (NULL, ?, ?)")
        .run("x".repeat(size), "2026-12-23T00:00:00.000Z");
    });
    assert.throws(() => write(200_000), (error: NodeJS.ErrnoException) =>
      error.code === "ENOSPC" && /磁盘空间不足，这次修改没有保存/u.test(error.message));
    // The first start after it filled up explains it the same way instead of offering a clean slate.
    assert.throws(() => write(200_000), (error: unknown) => workspaceProblem(error) === "disk_full");
    write(10);
    assert.equal((database.prepare("SELECT COUNT(*) AS n FROM sync_failures").get() as { n: number }).n, 1);
    const other = new DatabaseSync(join(folder, "store.sqlite"));
    other.exec("PRAGMA busy_timeout = 0");
    database.exec("BEGIN IMMEDIATE");
    assert.throws(() => withImmediateTransaction(other, () => undefined), /正被其他程序使用，这次修改没有保存/u);
    database.exec("ROLLBACK");
    other.close();
  } finally {
    database.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
});
