import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import type { BrowserPageOperator } from "../src/browser/types.js";
import { DeliveryResumeFileRepository } from
  "../src/delivery-resume-files/file-repository.js";
import type { DeliveryResumeFileCodec } from
  "../src/delivery-resume-files/types.js";
import { createDeliveryResumeFileTools } from
  "../src/tools/delivery-resume-file-tools.js";

const codec: DeliveryResumeFileCodec = {
  encodeText: (value) => Buffer.from(`text:${value}`, "utf8"),
  decodeText: (value) => Buffer.from(value).toString("utf8").slice(5),
  encodeBytes: (value) => Buffer.concat([Buffer.from("bytes:"), Buffer.from(value)]),
  decodeBytes: (value) => Buffer.from(value).subarray(6),
};
const content = Buffer.from("%PDF-1.7\n候选人原始简历\n%%EOF");

async function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}

function browser(ok: boolean, uploads: (readonly string[] | undefined)[]) {
  return {
    checkWriteAccess: () => ok
      ? { ok: true as const }
      : { ok: false as const, message: "尚未授予浏览器写权限" },
    uploadFile: async (_fillId: string, paths?: readonly string[]) => {
      uploads.push(paths);
      return { cancelled: false as const, filenames: ["resume.pdf"], fileCount: 1 };
    },
  } as unknown as BrowserPageOperator;
}

async function withRepository(
  run: (files: DeliveryResumeFileRepository, storage: string, id: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "coolto-delivery-preflight-"));
  try {
    const storage = join(root, "storage");
    const files = new DeliveryResumeFileRepository("owner-1", storage, codec);
    const imported = await files.importContent("resume.pdf", content);
    await run(files, storage, imported.id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function uploadTool(files: DeliveryResumeFileRepository, operator: BrowserPageOperator) {
  return createDeliveryResumeFileTools(files, operator)
    .find((tool) => tool.name === "browser_upload_delivery_resume")!;
}

test("denied write access never writes a decrypted staging copy", async () => {
  await withRepository(async (files, storage, id) => {
    const uploads: (readonly string[] | undefined)[] = [];
    const tool = uploadTool(files, browser(false, uploads));
    await assert.rejects(
      tool.execute("upload", { fileId: id, fillId: "file-1" }),
      /尚未授予浏览器写权限/u,
    );
    assert.equal(uploads.length, 0);
    assert.equal(await exists(join(storage, "staging")), false);
  });
});

test("granted write access stages the original once and uploads it", async () => {
  await withRepository(async (files, _storage, id) => {
    const uploads: (readonly string[] | undefined)[] = [];
    const tool = uploadTool(files, browser(true, uploads));
    const result = await tool.execute("upload", { fileId: id, fillId: "file-1" });
    assert.equal(uploads.length, 1);
    const staged = uploads[0]![0]!;
    assert.deepEqual(await readFile(staged), content);
    assert.equal((result.details as { uploaded: boolean }).uploaded, true);
    assert.doesNotMatch(JSON.stringify(result), /staging/u);
  });
});
