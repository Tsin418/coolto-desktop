import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import type { IpcMain } from "electron";

import { registerMaterialIpc, type MaterialIpcDependencies } from "../src/desktop/main/material/material-ipc.js";
import { DesktopMaterialViewService } from "../src/desktop/main/material/material-view-service.js";
import type { MaterialImportView, MaterialSelectedFileMetadata } from "../src/desktop/shared/types/material.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { MaterialImportService } from "../src/material/material-import-service.js";
import { MemoryMaterialRepository } from "../src/material/material-repository.js";

// Choosing the same file again looked exactly like a successful import.
test("importing the same file twice says so and keeps one material", async () => {
  const work = await mkdtemp(join(tmpdir(), "coolto-material-duplicate-"));
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  const path = join(work, "笔记.txt");
  await writeFile(path, "搭建本地 Agent，任务成功率 92%。");
  const repository = new MemoryMaterialRepository();
  const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
  const dispose = registerMaterialIpc({
    handle: (channel: string, handler: never) => { handlers.set(channel, handler); },
    removeHandler: () => undefined,
  } as unknown as IpcMain, {
    ownerId: "owner-1", repository, files,
    importer: new MaterialImportService(files, repository),
    views: new DesktopMaterialViewService(repository),
    selectPaths: async () => [path],
  } as unknown as MaterialIpcDependencies);
  const add = async () => {
    const [file] = await handlers.get("material:select")!({}) as MaterialSelectedFileMetadata[];
    return await handlers.get("material:import")!({}, { fileId: file!.id, title: file!.filename }) as MaterialImportView;
  };
  try {
    const first = await add();
    const second = await add();
    assert.equal(first.duplicate, false);
    assert.equal(second.duplicate, true);
    assert.equal(second.materialId, first.materialId);
    assert.equal((await repository.list()).length, 1);
  } finally {
    dispose();
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
});
