import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import type { IpcMain } from "electron";

import { DesktopMaterialViewService } from "../src/desktop/main/material/material-view-service.js";
import { registerMaterialIpc, type MaterialIpcDependencies } from "../src/desktop/main/material/material-ipc.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { RegistryMaterialFileBoundary } from "../src/material/material-file-boundary.js";
import { MaterialImportService, type MaterialParser } from "../src/material/material-import-service.js";
import { MemoryMaterialRepository } from "../src/material/material-repository.js";
import type { MaterialSelectedFileMetadata } from "../src/files/types.js";

// The material library picks files and imports each one right away; it never retries a
// picked file id. Every import must therefore release the picked bytes from the host.
type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

async function withMaterialIpc(
  parser: MaterialParser | undefined,
  run: (invoke: (channel: string, ...args: unknown[]) => Promise<unknown>, files: RegistryMaterialFileBoundary) => Promise<void>,
): Promise<void> {
  const work = await mkdtemp(join(tmpdir(), "coolto-material-ipc-"));
  const handlers = new Map<string, Handler>();
  const ipcMain = {
    handle: (channel: string, handler: Handler) => { handlers.set(channel, handler); },
    removeHandler: (channel: string) => { handlers.delete(channel); },
  } as unknown as IpcMain;
  const paths = [join(work, "张三简历.txt"), join(work, "notes.md")];
  await writeFile(paths[0]!, "实习经历：负责增长项目，转化率提升 35%。");
  await writeFile(paths[1]!, "# 笔记\n搭建本地 Agent。");
  const repository = new MemoryMaterialRepository();
  const files = new RegistryMaterialFileBoundary(new SelectedFileRegistry());
  const dependencies = {
    ownerId: "owner-1",
    repository,
    files,
    importer: new MaterialImportService(files, repository, parser),
    ocr: { process: async () => undefined },
    views: new DesktopMaterialViewService(repository),
    selectPaths: async () => paths,
  } as unknown as MaterialIpcDependencies;
  const dispose = registerMaterialIpc(ipcMain, dependencies);
  const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
  try { await run(invoke, files); } finally {
    dispose();
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

test("a successful import releases the picked file from the registry", () => withMaterialIpc(undefined, async (invoke, files) => {
  const picked = await invoke("material:select") as MaterialSelectedFileMetadata[];
  assert.equal(picked.length, 2);
  const first = await invoke("material:import", { fileId: picked[0]!.id, title: picked[0]!.filename }) as { materialId: string };
  assert.ok(first.materialId);
  assert.deepEqual(files.list().map((file) => file.id), [picked[1]!.id]);
  await invoke("material:import", { fileId: picked[1]!.id, title: picked[1]!.filename });
  assert.deepEqual(files.list(), []);
}));

test("a duplicate import releases the picked file too", () => withMaterialIpc(undefined, async (invoke, files) => {
  const [first] = await invoke("material:select") as MaterialSelectedFileMetadata[];
  await invoke("material:import", { fileId: first!.id });
  const again = (await invoke("material:select") as MaterialSelectedFileMetadata[])[0]!;
  await invoke("material:import", { fileId: again.id });
  assert.equal(files.list().some((file) => file.id === first!.id || file.id === again.id), false);
}));

test("a failed import releases the picked file and keeps the original error", () => {
  const parser: MaterialParser = { parse: async () => { throw new Error("材料解析失败"); } };
  return withMaterialIpc(parser, async (invoke, files) => {
    const picked = await invoke("material:select") as MaterialSelectedFileMetadata[];
    await assert.rejects(invoke("material:import", { fileId: picked[0]!.id }), /材料解析失败/u);
    assert.deepEqual(files.list().map((file) => file.id), [picked[1]!.id]);
  });
});

test("importing an id that was never picked still reports the registry error", () => withMaterialIpc(undefined, async (invoke, files) => {
  await invoke("material:select");
  await assert.rejects(invoke("material:import", { fileId: "attachment-not-picked" }), /未找到用户明确选择的附件/u);
  assert.equal(files.list().length, 2);
}));

test("a file dropped on the library is imported like a picked one, and its path stays in the host", () =>
  withMaterialIpc(undefined, async (invoke, files) => {
    const dropped = join(await mkdtemp(join(tmpdir(), "coolto-material-drop-")), "作品说明.txt");
    await writeFile(dropped, "把漏斗流失点做成 A/B 实验。");
    try {
      const captured = await invoke("material:capture-file", dropped) as MaterialSelectedFileMetadata[];
      assert.deepEqual(captured.map((file) => file.filename), ["作品说明.txt"]);
      assert.ok(!JSON.stringify(captured).includes("coolto-material-drop-"));
      const view = await invoke("material:import", { fileId: captured[0]!.id }) as { materialId: string };
      assert.ok(view.materialId);
      assert.deepEqual(files.list(), []);
      // webUtils has no path for something that is not a file on disk.
      assert.deepEqual(await invoke("material:capture-file", ""), []);
    } finally { await rm(join(dropped, ".."), { recursive: true, force: true }); }
  }));
