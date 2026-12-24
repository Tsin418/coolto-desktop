import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { ChosenResumeSources } from "../src/browser/resume-upload-approval.js";
import type { BrowserPageOperator } from "../src/browser/types.js";
import { DeliveryResumeFileRepository } from
  "../src/delivery-resume-files/file-repository.js";
import type { DeliveryResumeFileCodec } from
  "../src/delivery-resume-files/types.js";
import { chosenResumeSources } from
  "../src/desktop/main/agent-task/chosen-resume-sources.js";
import { ManagedResumeUploadService } from
  "../src/desktop/main/agent-task/managed-resume-upload-service.js";
import { createResumeUploadTools } from "../src/tools/browser/browser-upload-resume.js";

const codec: DeliveryResumeFileCodec = {
  encodeText: (value) => Buffer.from(`text:${value}`, "utf8"),
  decodeText: (value) => Buffer.from(value).toString("utf8").slice(5),
  encodeBytes: (value) => Buffer.concat([Buffer.from("bytes:"), Buffer.from(value)]),
  decodeBytes: (value) => Buffer.from(value).subarray(6),
};
const content = Buffer.from("%PDF-1.7\n候选人原始简历\n%%EOF");
const resume = {
  id: "resume-1", title: "陈晓岚-后端", status: "active", qualityStatus: "passed",
  contentHash: "a".repeat(64), structured: { language: "zh", contact: null, sections: [] },
};

async function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}

async function setup(run: (value: Awaited<ReturnType<typeof build>>) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "coolto-delivery-preflight-"));
  try { await run(await build(root)); } finally { await rm(root, { recursive: true, force: true }); }
}

async function build(root: string) {
  const storage = join(root, "storage");
  const files = new DeliveryResumeFileRepository("owner-1", storage, codec);
  const imported = await files.importContent("resume.pdf", content);
  const page = { granted: true, tabId: "tab-1", origin: "https://jobs.example", grants: [] as string[] };
  const uploads: { fillId: string; path: string; bytes: Buffer }[] = [];
  const operator = {
    checkWriteAccess: () => page.granted
      ? { ok: true as const }
      : { ok: false as const, message: "尚未授予浏览器写权限" },
    activeWriteTarget: () => ({ tabId: page.tabId, origin: page.origin }),
    grantWriteAccess: (reason: string) => { page.granted = true; page.grants.push(reason); },
    revokeWriteAccess: () => { page.granted = false; },
    isWriteAccessGranted: () => page.granted,
    isReviewing: () => false,
    readFileFieldLabel: async () => "Resume/CV",
    uploadFile: async (fillId: string, paths?: readonly string[]) => {
      uploads.push({ fillId, path: paths![0]!, bytes: await readFile(paths![0]!) });
      return { cancelled: false as const, filenames: ["resume.pdf"], fileCount: 1 };
    },
  } as unknown as BrowserPageOperator;
  const library = { ...resume };
  const managed = new ManagedResumeUploadService(
    join(root, "managed"), "https://qa.example", "owner", {} as never,
    { getResume: async () => ({ ...library }) } as never,
    { compileForPdf: async () => ({
      result: { qualified: true, pageCount: 1 }, pdf: Buffer.from(`%PDF ${library.contentHash}`),
    }) } as never,
    operator, { verifyIntegrity: async () => ({}) as never },
  );
  const sources: ChosenResumeSources = chosenResumeSources({
    managedResumeUploads: managed, deliveryResumeFiles: files,
  });
  const approvals = createActionApprovalManager({
    experienceWriter: {} as never, importProposalStore: {} as never,
    browserPageOperator: operator, chosenResumes: sources,
  });
  const failures: string[] = [];
  approvals.subscribe((event) => { if (event.type === "approval.failed") failures.push(event.message); });
  const tools = createResumeUploadTools(operator, approvals, sources);
  const call = (name: string, input: object) =>
    tools.find((tool) => tool.name === name)!.execute("upload", input as never);
  const answer = async (type: "accept" | "reject") => {
    const id = approvals.listPending()[0]!.id;
    await approvals.resolve(id, { type }).catch((error: Error) => failures.push(error.message));
  };
  return { storage, files, fileId: imported.id, page, uploads, library, approvals, failures, call, answer };
}

test("denied write access never writes a decrypted staging copy or shows a card", async () => {
  await setup(async (app) => {
    app.page.granted = false;
    await assert.rejects(
      app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" }),
      /尚未授予浏览器写权限/u,
    );
    assert.equal(app.approvals.listPending().length, 0);
    assert.equal(await exists(join(app.storage, "staging")), false);
  });
});

test("nothing reaches the page until the user accepted the card that names file and site", async () => {
  await setup(async (app) => {
    const result = await app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" });
    assert.equal(app.uploads.length, 0);
    assert.equal(await exists(join(app.storage, "staging")), false, "no decrypted copy before the answer");
    const card = app.approvals.listPending()[0]!;
    assert.deepEqual(card.preview.summary.map((field) => field.value),
      ["resume.pdf", "resume", "https://jobs.example", "Resume/CV"]);
    await app.answer("accept");
    assert.deepEqual(app.failures, []);
    assert.equal(app.uploads.length, 1);
    assert.equal(app.uploads[0]!.fillId, "file-1");
    assert.deepEqual(app.uploads[0]!.bytes, content);
    assert.doesNotMatch(JSON.stringify([result, card]), /staging|storage/u);
  });
});

test("a card that waited until the access ran out allows its one file and nothing after it", async () => {
  await setup(async (app) => {
    await app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" });
    app.page.granted = false;
    await app.answer("accept");
    assert.deepEqual([app.uploads.length, app.failures], [1, []]);
    assert.equal(app.page.granted, false, "the assistant has to ask before it fills in anything");
    app.page.granted = true;
    await app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" });
    await app.answer("accept");
    assert.deepEqual([app.uploads.length, app.page.granted], [2, true], "access the user gave stays");
  });
});

test("a rejected card uploads nothing", async () => {
  await setup(async (app) => {
    await app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" });
    await app.answer("reject");
    assert.equal(app.uploads.length, 0);
    assert.equal(await exists(join(app.storage, "staging")), false);
  });
});

test("a resume made in the app is uploaded as its current PDF", async () => {
  await setup(async (app) => {
    await app.call("browser_upload_library_resume", { resumeId: "resume-1", fillId: "file-1" });
    assert.equal(app.approvals.listPending()[0]!.preview.summary[0]!.value, "陈晓岚-后端.pdf");
    await app.answer("accept");
    assert.deepEqual(app.failures, []);
    assert.match(app.uploads[0]!.path, /陈晓岚-后端\.pdf$/u);
    assert.equal(app.uploads[0]!.bytes.toString(), `%PDF ${"a".repeat(64)}`);
    // Edited in between: the next upload carries the new text, not the file from before.
    app.library.contentHash = "b".repeat(64);
    await app.call("browser_upload_library_resume", { resumeId: "resume-1", fillId: "file-1" });
    await app.answer("accept");
    assert.equal(app.uploads[1]!.bytes.toString(), `%PDF ${"b".repeat(64)}`);
  });
});

test("a card does not upload to another page, or a resume that changed after it was shown", async () => {
  await setup(async (app) => {
    const ask = () => app.call("browser_upload_library_resume", { resumeId: "resume-1", fillId: "file-1" });
    await ask();
    app.page.origin = "https://other.example";
    await app.answer("accept");
    assert.match(app.failures.join(), /当前网页已不是 https:\/\/jobs\.example/u);
    app.page.origin = "https://jobs.example";
    app.failures.length = 0;
    await ask();
    app.library.contentHash = "c".repeat(64);
    await app.answer("accept");
    assert.match(app.failures.join(), /确认前已被修改/u);
    assert.equal(app.uploads.length, 0);
    app.library.status = "archived";
    await assert.rejects(ask(), /已归档，不能上传/u);
  });
});

test("an accepted card still uploads after the write access ran out while it waited", async () => {
  await setup(async (app) => {
    await app.call("browser_upload_delivery_resume", { fileId: app.fileId, fillId: "file-1" });
    app.page.granted = false;
    await app.answer("accept");
    assert.deepEqual(app.failures, []);
    assert.equal(app.uploads.length, 1);
    assert.deepEqual(app.page.grants, ["上传《resume.pdf》"]);
  });
});
