import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { readRestoreContent } from "../src/privacy/restore-content.js";
import { openExportEnvelope, parseExportEnvelope } from "../src/privacy/export-file.js";
import { syncScopeKey } from "../src/privacy/local-scope.js";
import { API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, PASSPHRASE, restoreFrom } from "./support/data-restore-workspace.js";

const { app } = await import("electron");
test.after(closeWorkspaces);

// One record that cannot be decrypted used to block its whole page and every export, so the
// rest could not be saved either. It is counted now, and the way out works to its end.
async function damaged(where: string) {
  const space = await openWorkspace();
  await fillWorkspace(space);
  await space.experienceEdits.execute((await space.experienceEdits.prepareCreate({
    category: "project", title: "第二条", organization: null, content: "还能读。", startDate: "2022-01", endDate: "2022-06", tags: [],
  })).id);
  const raw = new DatabaseSync(join(app.getPath("userData"), "sync", syncScopeKey(API, space.ownerId), "local-sync.sqlite"));
  raw.prepare(`UPDATE sync_entities SET payload = x'00' WHERE ${where}`).run();
  raw.close();
  return space;
}

test("the export leaves out a damaged record, says so, and restores without it", async () => {
  const space = await damaged("rowid = (SELECT MIN(rowid) FROM sync_entities WHERE entity_type = 'experience')");
  assert.throws(() => space.syncStore.listEntities("experience"), /有已保存的记录损坏/u, "a page never shows a shorter list as if it were all");
  const file = join(app.getPath("userData"), "partial.json");
  const result = await exportWorkspace(space, file);
  assert.deepEqual([result.status, result.unreadable], ["exported", 1]);
  const content = readRestoreContent(await openExportEnvelope(parseExportEnvelope(await readFile(file, "utf8")), PASSPHRASE));
  assert.ok(content);
  const fresh = await openWorkspace();
  const counts: any = await restoreFrom(fresh, file);
  assert.equal(counts.experience.added, 1);
  assert.equal(counts.resume.added, 1);
  assert.equal(fresh.syncStore.listEntities("experience").length, 1);
});

test("a database of which nothing can be read is not exported as an empty backup", async () => {
  const space = await damaged("1 = 1");
  await assert.rejects(exportWorkspace(space, join(app.getPath("userData"), "nothing.json")));
});
