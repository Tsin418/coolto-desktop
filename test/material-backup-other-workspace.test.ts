import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { MaterialImportService } from "../src/material/material-import-service.js";
import { MemoryMaterialRepository } from "../src/material/material-repository.js";
import { DesktopMaterialExportService } from "../src/desktop/main/material/material-export-service.js";

// A new computer has its own workspace id; the backup made on the old one was refused there.
test("a material backup made in another workspace restores into this one, once", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "coolto-material-moved-"));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
  const add = async (repository: MemoryMaterialRepository, ownerId: string, name: string) => {
    await writeFile(join(base, name), `${name}：负责增长项目，转化率提升 35%。`);
    const [file] = await files.registerPaths([join(base, name)]);
    await new MaterialImportService(files, repository).import({ ownerId, fileId: file!.id });
  };
  const old = new MemoryMaterialRepository("owner-old");
  await add(old, "owner-old", "甲.txt");
  await add(old, "owner-old", "乙.txt");
  const backup = join(base, "backup.json");
  await new DesktopMaterialExportService(old, "owner-old").exportToFile(backup);

  const here = new MemoryMaterialRepository("owner-new");
  await add(here, "owner-new", "乙.txt");
  const service = new DesktopMaterialExportService(here, "owner-new");
  assert.equal(await service.restoreFromFile(backup), 1, "the file that is already here is not added twice");
  assert.equal(await service.restoreFromFile(backup), 0);
  const entries = await here.list();
  assert.deepEqual(entries.map((entry) => entry.asset.metadata.originalFilename).sort(), ["甲.txt", "乙.txt"].sort());
  assert.ok(entries.every((entry) => entry.asset.identity.ownerId === "owner-new"));

  const changed = JSON.parse(await readFile(backup, "utf8")) as { records: Array<{ bytesBase64: string }> };
  changed.records[0]!.bytesBase64 = Buffer.from("something else").toString("base64");
  await writeFile(backup, JSON.stringify(changed));
  await assert.rejects(service.restoreFromFile(backup), /材料备份文件无效/u);
  assert.equal((await here.list()).length, 2);
});
