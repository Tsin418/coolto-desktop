import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { MaterialExportService } from "../src/material/material-export.js";
import { deriveMaterialId, hashMaterialBytes } from "../src/material/material-identity.js";
import { closeWorkspaces, openWorkspace } from "./support/data-restore-workspace.js";

const { DataRestoreService } = await import("../src/desktop/main/" + "privacy/restore/data-restore-service.js");
const folder = await mkdtemp(join(tmpdir(), "coolto-old-material-backup-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

/** What the material library of older versions wrote: its own format, and no password. */
async function oldBackup(): Promise<{ text: string; materialId: string }> {
  const old = await openWorkspace();
  const bytes = Buffer.from("带队完成迁移，成本下降 18%");
  const contentHash = hashMaterialBytes(bytes);
  const materialId = deriveMaterialId(old.ownerId, contentHash);
  await old.materials.save({
    asset: {
      schema: "material.asset", version: 1,
      identity: { materialId, ownerId: old.ownerId, contentHash, contentVersion: 1 },
      metadata: {
        title: "复盘", mediaKind: "text", sourceKind: "user_upload", sourceLabel: null,
        originalFilename: "复盘.txt", capturedAt: "2026-11-01T02:00:00.000Z",
      },
      processing: { status: "completed", ocr: null },
    },
    lifecycleStatus: "ready", classification: "unclassified", bytes: new Uint8Array(bytes),
    parsedText: bytes.toString("utf8"), parsedChunks: [], ocrText: null, ocrSegments: [], ocrBinding: null,
    relations: [], lastError: null,
  } as never);
  return { text: (await new MaterialExportService(old.materials).encode(old.ownerId)).toString("utf8"), materialId };
}

async function choose(space: Awaited<ReturnType<typeof openWorkspace>>, text: string) {
  const file = join(folder, "coolto-materials-backup.json");
  await writeFile(file, text);
  const service = new DataRestoreService({
    chooseFile: async () => file, targets: async () => space.targets as never,
    makeRoom: async () => undefined, assertIdle: () => undefined, quiesce: async () => undefined,
  });
  return { service, view: await service.choose() };
}

test("a backup from the material library of an older version restores without a password", async () => {
  const { text, materialId } = await oldBackup();
  const space = await openWorkspace();
  const { service, view } = await choose(space, text);
  assert.equal(view!.noPassphrase, true);
  const preview = await service.open(view!.restoreId, "");
  assert.deepEqual(preview.counts, [{ kind: "material", added: 1, existing: 0, invalid: 0, noRoom: 0 }]);
  assert.equal((await space.materials.list()).length, 0, "nothing is written before the confirmation");
  await service.apply(view!.restoreId);
  assert.equal((await space.materials.get(materialId))!.parsedText, "带队完成迁移，成本下降 18%");

  const again = await choose(space, text);
  const second = await again.service.open(again.view!.restoreId, "");
  assert.deepEqual(second.counts, [{ kind: "material", added: 0, existing: 1, invalid: 0, noRoom: 0 }]);
});

test("a changed file is skipped, a broken one is refused, and a normal export still needs its password", async () => {
  const { text } = await oldBackup();
  const space = await openWorkspace();
  const value = JSON.parse(text);
  value.records[0].bytesBase64 = Buffer.from("something else").toString("base64");
  const changed = await choose(space, JSON.stringify(value));
  const preview = await changed.service.open(changed.view!.restoreId, "");
  assert.deepEqual(preview.counts, [{ kind: "material", added: 0, existing: 0, invalid: 1, noRoom: 0 }]);
  await assert.rejects(choose(space, JSON.stringify({ ...value, exportedAt: 1 })), /已损坏/u);
  await assert.rejects(choose(space, text.slice(0, -20)), /不是 Coolto/u);

  const envelope = {
    format: "coolto-data-export", schemaVersion: 1, manifest: { body: {} }, payload: "",
    encryption: { salt: "", nonce: "", tag: "" }, createdAt: "2026-12-01T00:00:00.000Z",
  };
  const normal = await choose(space, JSON.stringify(envelope));
  assert.equal(normal.view!.noPassphrase, undefined);
  await assert.rejects(normal.service.open(normal.view!.restoreId, ""), /请输入导出密码/u);
});
