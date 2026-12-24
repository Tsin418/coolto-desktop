import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fsPromises, { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { register, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import type { MaterialStoredRecord } from "../src/material/material-repository.js";

// repository.key decrypts every stored material. It was written in place without a flush, so a
// power cut could leave it empty: opening the materials then threw, and since the material host
// opens with the user services, no other library opened either. A missing file was worse: a new
// key was minted over the materials the old one had encrypted.
const userData = await mkdtemp(join(tmpdir(), "coolto-material-key-"));
(globalThis as Record<string, unknown>).__cooltoMaterialKeyStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
};
const stubSource = ["app", "safeStorage"]
  .map((name) => `export const ${name} = globalThis.__cooltoMaterialKeyStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const keyWrites: { path: string; flushed: boolean }[] = [];
const writeOriginal = fsPromises.writeFile;
fsPromises.writeFile = (async (path, data, options) => {
  if (String(path).includes("repository.key")) {
    keyWrites.push({ path: String(path), flushed: (options as { flush?: boolean } | undefined)?.flush === true });
  }
  return writeOriginal(path, data, options);
}) as typeof writeOriginal;
syncBuiltinESMExports();

const { MaterialFileRepository } = await import("../src/desktop/main/material/material-file-repository.js");
const { syncScopeKey } = await import("../src/privacy/local-scope.js");
const ORIGIN = "local://desktop";
const REFUSED = /「附件与材料」的密钥文件.*数据没有被改动/u;

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const directoryOf = (owner: string) => join(userData, "materials", syncScopeKey(ORIGIN, owner));
const keyOf = (owner: string) => join(directoryOf(owner), "repository.key");
const open = (owner: string) => MaterialFileRepository.openForOwner(owner, ORIGIN);

function material(owner: string): MaterialStoredRecord {
  return {
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId: "mat_test", ownerId: owner, contentHash: "a".repeat(64), contentVersion: 1 },
      metadata: { title: "项目复盘", mediaKind: "text", sourceKind: "user_upload", sourceLabel: "Q1", originalFilename: "review.txt", capturedAt: "2026-01-02T03:04:05.000Z" },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", bytes: Buffer.from("raw"), parsedText: "负责 3 个项目的交付",
    parsedChunks: [], ocrText: null, ocrSegments: [], relations: [], lastError: null,
  };
}

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort();
}

test("a lost key never gets a replacement, and only the materials stop working", async () => {
  for (const [owner, lose] of [
    ["owner-missing", (key: string) => rm(key)],
    ["owner-empty", (key: string) => writeOriginal(key, "")],
    ["owner-zero-filled", async (key: string) => writeOriginal(key, Buffer.alloc((await stat(key)).size))],
    ["owner-garbled", (key: string) => writeOriginal(key, "torn write")],
  ] as const) {
    await (await open(owner)).save(material(owner));
    const key = keyOf(owner);
    const original = await readFile(key);
    await lose(key);
    const lost = existsSync(key) ? await readFile(key) : undefined;
    const before = await filesUnder(directoryOf(owner));

    // Opening succeeds: the user services that open with it must not fail over materials alone.
    const refused = await open(owner);
    await assert.rejects(refused.list(), REFUSED, owner);
    await assert.rejects(refused.save(material(owner)), REFUSED, owner);
    await assert.rejects(refused.proposalJournal().get("proposal-1"), REFUSED, owner);
    assert.deepEqual(await filesUnder(directoryOf(owner)), before, `${owner}: files changed`);
    assert.deepEqual(existsSync(key) ? await readFile(key) : undefined, lost, `${owner}: a new key was written`);

    // Putting the key back is all it takes.
    await writeOriginal(key, original);
    assert.deepEqual((await (await open(owner)).list()).map((entry) => entry.asset.metadata.title), ["项目复盘"]);
  }
});

test("clearing local data still works with a lost key, and the next open starts empty", async () => {
  const owner = "owner-clears";
  await (await open(owner)).save(material(owner));
  await rm(keyOf(owner));
  await (await open(owner)).clear();
  assert.equal(existsSync(directoryOf(owner)), false);
  const fresh = await open(owner);
  assert.deepEqual(await fresh.list(), []);
  await fresh.save(material(owner));
  assert.equal((await (await open(owner)).list()).length, 1);
});

test("a key lost before any material was saved does not get in the way", async () => {
  for (const [owner, lose] of [
    ["fresh-missing", (key: string) => rm(key)],
    ["fresh-empty", (key: string) => writeOriginal(key, "")],
  ] as const) {
    assert.deepEqual(await (await open(owner)).list(), []);
    await lose(keyOf(owner));
    await (await open(owner)).save(material(owner));
    assert.equal((await (await open(owner)).list()).length, 1, owner);
  }
});

test("the key is flushed to a temporary file before it takes its name", async () => {
  keyWrites.length = 0;
  const owner = "owner-durable";
  await open(owner);
  assert.equal(keyWrites.length, 1);
  assert.equal(keyWrites[0]!.flushed, true);
  assert.notEqual(keyWrites[0]!.path, keyOf(owner));
  assert.deepEqual((await readdir(directoryOf(owner))).filter((name) => name.includes("repository.key")), ["repository.key"]);
});
