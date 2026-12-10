import assert from "node:assert/strict";
import { mkdir, mkdtemp, open, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Registry errors reach the renderer as-is, so none of them may carry the absolute
// path of what the user picked. A hook on fs.promises.lstat lets a test remove the
// file between the registry's lstat() and realpath(), as a sync client might.
const fsp = createRequire(import.meta.url)("node:fs/promises") as typeof import("node:fs/promises");
const originalLstat = fsp.lstat;
let afterLstat: ((path: string) => Promise<void>) | undefined;
(fsp as { lstat: unknown }).lstat = async (...args: Parameters<typeof originalLstat>) => {
  const result = await originalLstat(...args);
  await afterLstat?.(String(args[0]));
  return result;
};
syncBuiltinESMExports();
const { SelectedFileRegistry } = await import("../src/files/selected-file-registry.js");

async function withWork(run: (work: string) => Promise<void>): Promise<void> {
  const work = await mkdtemp(join(tmpdir(), "coolto-registry-leak-"));
  try { await run(work); } finally {
    afterLstat = undefined;
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
  try { await promise; } catch (error) {
    assert.ok(error instanceof Error);
    return error;
  }
  assert.fail("expected the registry to reject");
}

async function assertNoPath(error: Error, work: string): Promise<void> {
  for (const path of new Set([work, await realpath(work)])) {
    assert.ok(!error.message.includes(path), `message leaks a path: ${error.message}`);
  }
  assert.equal("path" in error, false, "error must not carry a raw fs path property");
}

test("a folder named like a document is rejected by its name only", () => withWork(async (work) => {
  const folder = join(work, "项目笔记.md");
  await mkdir(folder);
  const registry = new SelectedFileRegistry();
  for (const attempt of [() => registry.registerPaths([folder]), () => registry.registerMaterialPaths([folder])]) {
    const error = await rejectionOf(attempt());
    assert.match(error.message, /附件不是普通文件：项目笔记\.md/u);
    await assertNoPath(error, work);
  }
  assert.deepEqual(registry.listMaterial(), []);
}));

test("a file removed between lstat and realpath reports the invalidated-file error", () => withWork(async (work) => {
  const path = join(work, "简历-已移动.pdf");
  await writeFile(path, "%PDF-1.4");
  afterLstat = async (target) => {
    if (target === path) await unlink(path);
  };
  const error = await rejectionOf(new SelectedFileRegistry().replacePaths([path]));
  assert.match(error.message, /附件“简历-已移动\.pdf”已失效或被替换/u);
  await assertNoPath(error, work);
}));

test("raw errors from stat and read on the open file carry no path", () => withWork(async (work) => {
  const path = join(work, "经历.txt");
  await writeFile(path, "负责增长项目。");
  const probe = await open(path, "r");
  const proto = Object.getPrototypeOf(probe) as Record<string, unknown>;
  await probe.close();
  const failing = (syscall: string) => async () => {
    throw Object.assign(new Error(`EIO: i/o error, ${syscall} '${path}'`), { code: "EIO", syscall, path });
  };
  for (const methods of [["stat"], ["read", "readFile"]]) {
    const saved = methods.map((name) => [name, proto[name]] as const);
    for (const name of methods) proto[name] = failing(name);
    try {
      const error = await rejectionOf(new SelectedFileRegistry().registerPaths([path]));
      assert.match(error.message, /附件“经历\.txt”已失效或被替换/u);
      await assertNoPath(error, work);
    } finally {
      for (const [name, value] of saved) proto[name] = value;
    }
  }
}));

test.after(() => {
  (fsp as { lstat: unknown }).lstat = originalLstat;
  syncBuiltinESMExports();
});
