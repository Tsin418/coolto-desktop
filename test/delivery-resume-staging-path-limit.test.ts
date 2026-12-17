import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";

import { DeliveryResumeFileRepository } from
  "../src/delivery-resume-files/file-repository.js";
import type { DeliveryResumeFileCodec } from
  "../src/delivery-resume-files/types.js";
import {
  browserUploadPath,
  exceedsUploadPathLimit,
  WINDOWS_UPLOAD_PATH_MAX,
} from "../src/delivery-resume-files/upload-staging-path.js";

const codec: DeliveryResumeFileCodec = {
  encodeText: (value) => Buffer.from(value, "utf8"),
  decodeText: (value) => Buffer.from(value).toString("utf8"),
  encodeBytes: (value) => value,
  decodeBytes: (value) => value,
};
const windowsOnly = { skip: process.platform === "win32" ? false : "Windows MAX_PATH" };
// C:\Users\zhangsan\AppData\Roaming\Coolto\delivery-resume-files\<32 hex scope>
const REAL_REPOSITORY_DIR_LENGTH = 95;
// 121 characters: legal on Windows and fits in Explorer under the user's Desktop.
const LONG_NAME = "Zhang_San_Senior_Frontend_Engineer_Resume_2026_ByteDance_Web_" +
  "Infrastructure_Team_Application_Final_Version_v3_Updated.pdf";

async function repositoryDirectory(root: string, length: number): Promise<string> {
  const pad = length - root.length - 1;
  assert.ok(pad > 0, "temp dir shorter than the simulated repository dir");
  const directory = join(root, "d".repeat(pad));
  await mkdir(directory, { recursive: true });
  return directory;
}

test("each staged copy gets a short folder so the original name keeps the path budget", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-stage-short-"));
  try {
    const files = new DeliveryResumeFileRepository("owner-1", join(root, "storage"), codec);
    const saved = await files.importContent("张三-产品经理.pdf", Buffer.from("%PDF-1.7\nx"));
    const [first, second] = await Promise.all([files.stage(saved.id), files.stage(saved.id)]);
    for (const staged of [first, second]) {
      assert.equal(basename(staged), "张三-产品经理.pdf");
      assert.ok(basename(dirname(staged)).length <= 8, basename(dirname(staged)));
    }
    assert.notEqual(dirname(first), dirname(second));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("only win32 paths past 259 characters are handed to Chromium in \\\\?\\ form", () => {
  const atLimit = `C:\\${"a".repeat(WINDOWS_UPLOAD_PATH_MAX - 3)}`;
  assert.equal(atLimit.length, 259);
  assert.equal(exceedsUploadPathLimit(atLimit, "win32"), false);
  assert.equal(browserUploadPath(atLimit, "win32"), atLimit);
  assert.equal(browserUploadPath(`${atLimit}b`, "win32"), `\\\\?\\${atLimit}b`);
  const unc = `\\\\server\\share\\${"u".repeat(260)}.pdf`;
  assert.equal(browserUploadPath(unc, "win32"), `\\\\?\\UNC\\server\\share\\${"u".repeat(260)}.pdf`);
  const posixPath = `/${"a".repeat(400)}`;
  assert.equal(exceedsUploadPathLimit(posixPath, "darwin"), false);
  assert.equal(browserUploadPath(posixPath, "darwin"), posixPath);
});

test("a long original name in the real Windows layout stages within MAX_PATH", windowsOnly, async () => {
  const root = join(tmpdir(), `coolto-max-path-${process.pid}`);
  try {
    const directory = await repositoryDirectory(root, REAL_REPOSITORY_DIR_LENGTH);
    const files = new DeliveryResumeFileRepository("owner-1", directory, codec);
    const content = Buffer.from("%PDF-1.4\nfake");
    const saved = await files.importContent(LONG_NAME, content);
    const staged = await files.stage(saved.id);
    assert.ok(staged.length <= 259, `staged path is ${staged.length} characters`);
    assert.equal(basename(staged), LONG_NAME);
    assert.deepEqual(await readFile(staged), content);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a path still past MAX_PATH is handed over in the \\\\?\\ form Chromium can read", windowsOnly, async () => {
  const root = join(tmpdir(), `coolto-max-path-over-${process.pid}`);
  try {
    const directory = await repositoryDirectory(root, 130);
    const files = new DeliveryResumeFileRepository("owner-1", directory, codec);
    const content = Buffer.from("%PDF-1.4\nfake");
    const saved = await files.importContent(LONG_NAME, content);
    const staged = await files.stage(saved.id);
    assert.ok(staged.startsWith("\\\\?\\"), staged);
    assert.ok(staged.length - 4 > 259);
    assert.equal(basename(staged), LONG_NAME);
    assert.deepEqual(await readFile(staged), content);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});
