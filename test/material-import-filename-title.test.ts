import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { MaterialImportService } from "../src/material/material-import-service.js";

// The material library imports each picked file with `title: file.filename`. A title
// such as "张三简历.txt" looks like a host name to the material text check, so every
// import from the library failed. The file's own name must give the usual title.
test("importing with the file's own name as title uses the name without its extension", async () => {
  const work = await mkdtemp(join(tmpdir(), "coolto-material-title-"));
  try {
    const names = ["张三简历.txt", "resume.TXT", "notes.md"];
    for (const name of names) await writeFile(join(work, name), `${name}：负责增长项目，转化率提升 35%。`);
    const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
    const importer = new MaterialImportService(files);
    const selected = await files.registerPaths(names.map((name) => join(work, name)));
    const titles: string[] = [];
    for (const file of selected) {
      const result = await importer.import({ fileId: file.id, ownerId: "owner-1", title: file.filename });
      titles.push(result.record.asset.metadata.title);
    }
    assert.deepEqual(titles, ["张三简历", "resume", "notes"]);
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a title the user typed is still kept as given", async () => {
  const work = await mkdtemp(join(tmpdir(), "coolto-material-title-"));
  try {
    await writeFile(join(work, "a.txt"), "负责增长项目。");
    const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
    const [file] = await files.registerPaths([join(work, "a.txt")]);
    const result = await new MaterialImportService(files)
      .import({ fileId: file!.id, ownerId: "owner-1", title: "增长项目经历" });
    assert.equal(result.record.asset.metadata.title, "增长项目经历");
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
});
