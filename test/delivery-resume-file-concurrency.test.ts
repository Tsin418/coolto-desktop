import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { DeliveryResumeFileRepository } from
  "../src/delivery-resume-files/file-repository.js";
import type { DeliveryResumeFileCodec } from
  "../src/delivery-resume-files/types.js";

const codec: DeliveryResumeFileCodec = {
  encodeText: (value) => Buffer.from(value, "utf8"),
  decodeText: (value) => Buffer.from(value).toString("utf8"),
  encodeBytes: (value) => value,
  decodeBytes: (value) => value,
};

// A large body keeps the blob write in flight while the user action runs, which is
// how the agent tool `save_selected_file_as_delivery_resume` overlaps a UI change.
function pdf(tag: string): Buffer {
  return Buffer.concat([Buffer.from(`%PDF-1.7 ${tag}\n`), Buffer.alloc(2_000_000, tag)]);
}

async function withRepository(
  run: (repo: DeliveryResumeFileRepository, directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-delivery-lock-"));
  try {
    await run(new DeliveryResumeFileRepository("owner-1", directory, codec), directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("an agent import running alongside a user rename keeps the new name", async () => {
  await withRepository(async (repo) => {
    const a = await repo.importContent("A.pdf", pdf("A"));
    const [b] = await Promise.all([
      repo.importContent("B.pdf", pdf("B")),
      repo.rename(a.id, "Renamed A"),
    ]);
    const titles = new Map((await repo.list()).map((file) => [file.id, file.title] as const));
    assert.deepEqual(titles, new Map([[a.id, "Renamed A"], [b.id, "B"]]));
  });
});

test("an agent import running alongside a user delete does not bring the file back", async () => {
  await withRepository(async (repo, directory) => {
    const a = await repo.importContent("A.pdf", pdf("A"));
    const [b] = await Promise.all([
      repo.importContent("B.pdf", pdf("B")),
      repo.delete(a.id),
    ]);
    const files = await repo.list();
    assert.deepEqual(files.map((file) => file.id), [b.id]);
    assert.equal(files[0]?.preferred, true, "the only remaining file must be preferred");
    for (const file of files) await repo.stage(file.id);
    const blobs = (await readdir(directory)).filter((name) => name.endsWith(".blob.coolto"));
    assert.equal(blobs.length, 1);
  });
});

test("concurrent imports from separate repository instances keep every file", async () => {
  await withRepository(async (repo, directory) => {
    const other = new DeliveryResumeFileRepository("owner-1", directory, codec);
    const imported = await Promise.all([
      repo.importContent("A.pdf", pdf("A")),
      other.importContent("B.pdf", pdf("B")),
      repo.importContent("C.pdf", pdf("C")),
    ]);
    const files = await repo.list();
    assert.deepEqual(
      files.map((file) => file.id).sort(),
      imported.map((file) => file.id).sort(),
    );
    assert.deepEqual(files.map((file) => file.slot).sort(), [1, 2, 3]);
    assert.equal(files.filter((file) => file.preferred).length, 1);
  });
});

test("preferring a file while another file is renamed keeps both changes", async () => {
  await withRepository(async (repo) => {
    const a = await repo.importContent("A.pdf", pdf("A"));
    const b = await repo.importContent("B.pdf", pdf("B"));
    await Promise.all([repo.setPreferred(b.id), repo.rename(a.id, "Renamed A")]);
    const byId = new Map((await repo.list()).map((file) => [file.id, file]));
    assert.equal(byId.get(a.id)?.title, "Renamed A");
    assert.equal(byId.get(a.id)?.preferred, false);
    assert.equal(byId.get(b.id)?.preferred, true);
  });
});
