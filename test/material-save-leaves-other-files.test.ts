import assert from "node:assert/strict";
import crypto from "node:crypto";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { EncryptedMaterialRepository, type MaterialStoredRecord } from "../src/material/material-repository.js";
import { writeMaterialEncrypted } from "../src/material/material-repository-crypto.js";

const OWNER = "owner-1";

function record(index: number, text = `第 ${index} 份材料`): MaterialStoredRecord {
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: `mat_${index}`, ownerId: OWNER, contentHash: String(index).padStart(64, "a"), contentVersion: 1 },
      metadata: { title: `材料 ${index}`, mediaKind: "text", sourceKind: "user_upload", sourceLabel: null, originalFilename: `${index}.txt`, capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", classification: "unclassified", bytes: Buffer.from(`原文 ${index}`),
    parsedText: text, parsedChunks: [], ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

async function library(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), "coolto-material-files-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const key = crypto.randomBytes(32);
  const repository = new EncryptedMaterialRepository(root, OWNER, key);
  await repository.saveMany([1, 2, 3, 4, 5, 6].map((index) => record(index)));
  const generations = join(root, Buffer.from(OWNER).toString("base64url"), "generations");
  /** Encryption uses a new nonce each time, so a file that was written again has other bytes. */
  const files = async (generation: string): Promise<Map<string, string>> => {
    const found = new Map<string, string>();
    for (const folder of ["records", "raw"]) {
      for (const name of await readdir(join(generations, generation, folder))) {
        found.set(`${folder}/${name}`, (await readFile(join(generations, generation, folder, name))).toString("base64"));
      }
    }
    return found;
  };
  /** Names of all stored files that belong to one material, in every generation. */
  const filesOf = async (id: string) => (await readdir(join(generations, ".."), { recursive: true }))
    .filter((name) => /[\\/](?:records|raw)[\\/]/u.test(name) && name.includes(`${id}.`));
  /** The state after a deletion of which only the first half got to the disk. */
  const setMarker = (generation: string, previousGeneration: string) => writeMaterialEncrypted(
    join(generations, "..", "commit.enc"), { schema: "material.repository.commit", version: 1, generation, previousGeneration },
    key, `coolto-material:v1:${OWNER}:default:commit`,
  );
  return {
    files, filesOf, folder: generations, generations: () => readdir(generations), repository, setMarker,
    open: (folderName = ".") => new EncryptedMaterialRepository(join(root, folderName), OWNER, key),
  };
}

/** A library of scanned PDF files must not be encrypted and written again for one new title. */
test("saving one material writes only the files of that material", async (t) => {
  const { files, generations, open, repository } = await library(t);
  const [first] = await generations();
  const before = await files(first!);

  await repository.update("mat_3", (current) => ({ ...current, parsedText: "改过的文字" }));
  const second = (await generations()).find((name) => name !== first)!;
  const after = await files(second);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  assert.deepEqual([...after].filter(([name, bytes]) => before.get(name) !== bytes).map(([name]) => name).sort(),
    ["raw/mat_3.bin", "records/mat_3.enc"]);

  // Two more saves remove the generation the untouched files were first written in.
  await repository.save(record(7));
  await repository.remove("mat_1");
  assert.equal((await generations()).includes(first!), false);
  const reopened = open();
  assert.deepEqual((await reopened.exportAll()).map((item) => [item.asset.identity.materialId, item.parsedText, Buffer.from(item.bytes).toString()]), [
    ["mat_2", "第 2 份材料", "原文 2"], ["mat_3", "改过的文字", "原文 3"], ["mat_4", "第 4 份材料", "原文 4"],
    ["mat_5", "第 5 份材料", "原文 5"], ["mat_6", "第 6 份材料", "原文 6"], ["mat_7", "第 7 份材料", "原文 7"],
  ]);
});

test("saving one material does not decrypt the others", async (t) => {
  const { repository } = await library(t);
  const real = crypto.createDecipheriv;
  let decrypted = 0;
  t.after(() => { crypto.createDecipheriv = real; syncBuiltinESMExports(); });
  crypto.createDecipheriv = ((...input: Parameters<typeof real>) => { decrypted += 1; return real(...input); }) as typeof real;
  syncBuiltinESMExports();
  await repository.update("mat_3", (current) => ({ ...current, parsedText: "改过的文字" }));
  // The commit marker (read again before old files are removed), the catalog, and this material's two files.
  assert.ok(decrypted <= 7, `decrypted ${decrypted} files`);
});

test("a material whose reading was interrupted stays queued after another material is saved", async (t) => {
  const { open, repository } = await library(t);
  await repository.update("mat_2", (current) => ({
    ...current, lifecycleStatus: "processing",
    asset: { ...current.asset, processing: { status: "processing", ocr: null } },
  }));
  const restarted = open();
  await restarted.save(record(8));
  assert.equal((await restarted.get("mat_2"))!.lifecycleStatus, "queued");
  assert.equal((await open().get("mat_2"))!.lifecycleStatus, "queued");
});

const ids = async (repository: EncryptedMaterialRepository) =>
  (await repository.exportAll()).map((item) => item.asset.identity.materialId);

test("a deleted material is gone from the disk at once, and the others keep their fallback", async (t) => {
  const { filesOf, folder, generations, open, repository } = await library(t);
  await repository.update("mat_2", (current) => ({ ...current, parsedText: "改过的文字" }));
  assert.equal((await filesOf("mat_1")).length, 4, "a normal save keeps the state before it as a fallback");
  await repository.remove("mat_1");
  assert.deepEqual(await filesOf("mat_1"), []);

  // Damage to one state is still survived with the other, whichever of the two is the current one.
  const kept = await generations();
  assert.equal(kept.length, 2);
  for (const generation of kept) {
    const copy = join(folder, "..", "..", "copy", Buffer.from(OWNER).toString("base64url"));
    await rm(copy, { recursive: true, force: true });
    await cp(join(folder, ".."), copy, { recursive: true });
    const catalog = join(copy, "generations", generation, "catalog.enc");
    await writeFile(catalog, (await readFile(catalog)).subarray(0, 40));
    assert.deepEqual(await ids(open("copy")), ["mat_2", "mat_3", "mat_4", "mat_5", "mat_6"]);
  }
  assert.equal((await repository.get("mat_2"))!.parsedText, "改过的文字");
});

test("a deletion that was interrupted halfway is finished at the next start, once", async (t) => {
  const { filesOf, folder, generations, open, repository, setMarker } = await library(t);
  const [before] = await generations();
  await cp(join(folder, before!), join(folder, "..", "saved"), { recursive: true });
  await repository.remove("mat_1");
  const [current, other] = await generations();
  await rm(join(folder, other!), { recursive: true });
  await cp(join(folder, "..", "saved"), join(folder, before!), { recursive: true });
  await rm(join(folder, "..", "saved"), { recursive: true });
  await setMarker(current!, before!);
  assert.equal((await filesOf("mat_1")).length, 2);

  assert.deepEqual(await ids(open()), ["mat_2", "mat_3", "mat_4", "mat_5", "mat_6"]);
  assert.deepEqual(await filesOf("mat_1"), []);
  const after = (await generations()).sort();
  await open().list();
  assert.deepEqual((await generations()).sort(), after, "a start with nothing left to remove writes nothing");
});
