import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { MaterialDamagedError } from "../src/material/material-damaged-error.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { MaterialImportService } from "../src/material/material-import-service.js";
import { EncryptedMaterialRepository } from "../src/material/material-repository.js";
import { MaterialViewService } from "../src/material/material-view.js";

/** Two imported texts, the first of which has half of its record left. */
async function damagedLibrary(t: { after(fn: () => Promise<void>): void }) {
  const base = await mkdtemp(join(tmpdir(), "coolto-material-damaged-"));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const root = join(base, "materials");
  const key = randomBytes(32);
  const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
  const open = () => new EncryptedMaterialRepository(root, "owner-1", key);
  const add = async (name: string, repository = open()) => {
    await writeFile(join(base, name), `${name}：负责增长项目，转化率提升 35%。`);
    const [file] = await files.registerPaths([join(base, name)]);
    return new MaterialImportService(files, repository).import({ ownerId: "owner-1", fileId: file!.id });
  };
  const id = (await add("甲.txt")).record.asset.identity.materialId;
  await add("乙.txt");
  const generations = join(root, Buffer.from("owner-1").toString("base64url"), "generations");
  for (const generation of await readdir(generations)) {
    const path = join(generations, generation, "records", `${id}.enc`);
    const bytes = await readFile(path).catch(() => undefined);
    if (bytes) await writeFile(path, bytes.subarray(0, bytes.length >> 1));
  }
  return { add, id, open };
}

test("a damaged material blocks neither a new import nor the search, and is not dropped", async (t) => {
  const { add, id, open } = await damagedLibrary(t);
  await assert.rejects(open().get(id), MaterialDamagedError);
  await add("丙.txt");
  assert.equal((await open().list()).length, 3);
  const found = await new MaterialViewService(open()).list({ query: "增长项目" });
  assert.deepEqual(found.map((item) => item.originalFilename).sort(), ["丙.txt", "乙.txt"]);
  await add("丁.txt");
  await assert.rejects(open().get(id), MaterialDamagedError, "still there, still damaged");
});

test("importing the same file again repairs its damaged material", async (t) => {
  const { add, id, open } = await damagedLibrary(t);
  assert.equal((await add("甲.txt")).duplicate, false);
  assert.match((await open().get(id))!.parsedText!, /甲\.txt/u);
  assert.equal((await open().list()).length, 2);
});
