import assert from "node:assert/strict";
import { appendFile, mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";

// A file still being written (sync client, download) can grow between the size check
// and the read. The registry must never hold more than the 20MB limit in memory.
const LIMIT = 20 * 1024 * 1024;

interface GrowthRun {
  bytesRead: number;
  error?: Error;
}

async function registerWhileGrowing(initial: string, growBy: number): Promise<GrowthRun> {
  const work = await mkdtemp(join(tmpdir(), "coolto-registry-size-"));
  const path = join(work, "growing.txt");
  await writeFile(path, initial);
  const probe = await open(path, "r");
  const proto = Object.getPrototypeOf(probe) as Record<string, (...args: unknown[]) => Promise<unknown>>;
  await probe.close();
  const saved = { stat: proto.stat!, read: proto.read!, readFile: proto.readFile! };
  const run: GrowthRun = { bytesRead: 0 };
  let grown = false;
  proto.stat = async function (this: unknown, ...args: unknown[]) {
    const result = await saved.stat.apply(this, args);
    if (!grown) {
      grown = true;
      await appendFile(path, Buffer.alloc(growBy, 0x61));
    }
    return result;
  };
  proto.read = async function (this: unknown, ...args: unknown[]) {
    const result = await saved.read.apply(this, args) as { bytesRead: number };
    run.bytesRead += result.bytesRead;
    return result;
  };
  proto.readFile = async function (this: unknown, ...args: unknown[]) {
    const result = await saved.readFile.apply(this, args) as Buffer;
    run.bytesRead += result.byteLength;
    return result;
  };
  try {
    await new SelectedFileRegistry().registerPaths([path]);
  } catch (error) {
    run.error = error as Error;
  } finally {
    Object.assign(proto, saved);
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
  return run;
}

for (const [label, initial] of [["a small file", "small"], ["an empty file", ""]] as const) {
  test(`${label} that grows past 20MB after the size check is rejected without reading it all`, async () => {
    const run = await registerWhileGrowing(initial, LIMIT + 1024 * 1024);
    assert.match(run.error?.message ?? "no error", /附件超过 20MB：growing\.txt/u);
    assert.ok(run.bytesRead <= LIMIT + 1, `read ${run.bytesRead} bytes, limit is ${LIMIT}`);
  });
}

test("a file that grows but stays under 20MB is still reported as changed", async () => {
  const run = await registerWhileGrowing("small", 1024);
  assert.match(run.error?.message ?? "no error", /附件“growing\.txt”已失效或被替换/u);
});
