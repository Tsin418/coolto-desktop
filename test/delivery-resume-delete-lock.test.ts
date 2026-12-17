import assert from "node:assert/strict";
import { closeSync, constants, existsSync, openSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { DeliveryResumeFileRepository } from
  "../src/delivery-resume-files/file-repository.js";
import type { DeliveryResumeFileCodec } from
  "../src/delivery-resume-files/types.js";

/** libuv UV_FS_O_EXLOCK: share mode 0, like a scanner or indexer holding the file. */
const UV_FS_O_EXLOCK = 0x10000000;
const windowsOnly = { skip: process.platform === "win32" ? false : "Windows share-mode locks" };

const codec: DeliveryResumeFileCodec = {
  encodeText: (value) => Buffer.from(value, "utf8"),
  decodeText: (value) => Buffer.from(value).toString("utf8"),
  encodeBytes: (value) => value,
  decodeBytes: (value) => value,
};

function holdLock(path: string, milliseconds: number): Promise<void> {
  const fd = openSync(path, UV_FS_O_EXLOCK | constants.O_RDONLY);
  return new Promise((resolve) => setTimeout(() => {
    closeSync(fd);
    resolve();
  }, milliseconds));
}

async function blobsOnDisk(directory: string): Promise<string[]> {
  return (await readdir(directory)).filter((name) => name.endsWith(".blob.coolto"));
}

test("deleting an original resume survives a brief Windows lock on its blob", windowsOnly, async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-delivery-lock-"));
  try {
    const files = new DeliveryResumeFileRepository("owner-1", directory, codec);
    const saved = await files.importContent("resume.pdf", Buffer.from("%PDF-1.4\nfake"));
    const released = holdLock(join(directory, `${saved.id}.blob.coolto`), 120);

    await files.delete(saved.id);
    await released;

    assert.deepEqual(await files.list(), []);
    assert.deepEqual(await blobsOnDisk(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a lasting lock keeps the original resume listed so the delete can be retried", windowsOnly, async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-delivery-lock-"));
  try {
    const files = new DeliveryResumeFileRepository("owner-1", directory, codec);
    const saved = await files.importContent("resume.pdf", Buffer.from("%PDF-1.4\nfake"));
    const blob = join(directory, `${saved.id}.blob.coolto`);
    const released = holdLock(blob, 1_500);

    await assert.rejects(files.delete(saved.id), { code: "EBUSY" });
    assert.deepEqual((await files.list()).map((file) => file.id), [saved.id]);
    assert.equal(existsSync(blob), true);

    await released;
    await files.delete(saved.id);
    assert.deepEqual(await files.list(), []);
    assert.deepEqual(await blobsOnDisk(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
