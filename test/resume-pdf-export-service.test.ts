import assert from "node:assert/strict";
import test from "node:test";

import { ResumePdfExportService } from "../src/desktop/main/resume-pdf-export-service.js";
import { ResumePdfExportError } from "../src/resume/export/errors.js";
import type { ResumePdfExportApprovalPayload } from "../src/resume/export/types.js";
import { sha256, stableStringify } from "../src/resume/stable-snapshot.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

test("save dialog cancellation performs no compile or write", async () => {
  const calls: string[] = [];
  const service = serviceFixture(calls, undefined);
  const result = await service.exportPdf(await payloadFixture());
  assert.deepEqual(result, { status: "cancelled" });
  assert.deepEqual(calls, ["dialog"]);
});

test("desktop PDF export orders dialog, compile, verify, and atomic write", async () => {
  const calls: string[] = [];
  const service = serviceFixture(calls, "/tmp/CV final");
  const result = await service.exportPdf(await payloadFixture());
  assert.equal(result.status, "exported");
  if (result.status === "exported") assert.equal(result.filePath, "/tmp/CV final.pdf");
  assert.deepEqual(calls, ["dialog", "compile", "verify", "write:/tmp/CV final.pdf"]);
});

test("tampered approved structure fails before opening the save dialog", async () => {
  const calls: string[] = [];
  const payload = await payloadFixture();
  payload.structure.sections[0]!.heading = "tampered";
  await assert.rejects(
    serviceFixture(calls, "/tmp/resume.pdf").exportPdf(payload),
    (error: unknown) =>
      error instanceof ResumePdfExportError && error.code === "resume_pdf_payload_changed",
  );
  assert.deepEqual(calls, []);
});

// A folder the user may not write to and a PDF still open in a reader both ended in
// "操作未完成，请重新打开当前内容后再试": nothing about the place or the file.
test("an export that cannot be written says what to do about it", async () => {
  for (const [failure, expected] of [
    [{ code: "EPERM", syscall: "open" }, /没有存成，请换一个文件夹再试/u],
    [{ code: "EPERM", syscall: "rename" }, /同名文件正被其他程序打开/u],
    [{ code: "EBUSY", syscall: "rename" }, /同名文件正被其他程序打开/u],
    [{ code: "ENOSPC", syscall: "write" }, /磁盘空间不足/u],
  ] as const) {
    const cause = Object.assign(new Error("EPERM: operation not permitted"), failure);
    await assert.rejects(
      async () => serviceFixture([], "/tmp/CV.pdf", async () => { throw cause; }).exportPdf(await payloadFixture()),
      (error: unknown) => error instanceof Error && expected.test(error.message) && error.cause === cause,
    );
  }
});

function serviceFixture(calls: string[], path: string | undefined, write?: () => Promise<void>) {
  const compileResultPromise = payloadFixture().then((payload) => payload.compileResult);
  return new ResumePdfExportService(
    {
      compile: async () => compileResultPromise,
      compileForPdf: async () => {
        calls.push("compile");
        return { result: await compileResultPromise, pdf: Buffer.from("valid-pdf") };
      },
    },
    { choosePath: async () => { calls.push("dialog"); return path; } },
    {
      verifyIntegrity: async () => {
        calls.push("verify");
        return postflightFixture();
      },
      writer: { write: write ?? (async (filePath) => { calls.push(`write:${filePath}`); }) },
    },
  );
}

async function payloadFixture(): Promise<ResumePdfExportApprovalPayload> {
  const { proposalBuilder, ready } = await createReadySaveFixture();
  const save = proposalBuilder.build({
    candidateId: ready.candidateId, expectedRevision: ready.revision,
    title: "resume", mode: "new_resume",
  });
  return {
    proposalId: "pdf-1", source: "candidate", title: "resume",
    candidateId: ready.candidateId, candidateRevision: ready.revision,
    suggestedFilename: "resume.pdf",
    structureHash: sha256(stableStringify(save.structured)), structure: save.structured,
    compileResult: ready.compileResult,
  };
}

function postflightFixture() {
  return {
    valid: true, pageCount: 1, widthPoints: 595.28, heightPoints: 841.89,
    isA4Portrait: true, hasTextLayer: true, extractedText: "resume",
    embeddedFontNames: ["NotoSerifSC-Regular", "LiberationSerif"], missingFontNames: [],
    cjkFontNames: ["NotoSerifSC-Regular"], latinFontNames: ["LiberationSerif"],
    hasLatinResumeFont: true, hasCjkResumeFont: true, violations: [],
  };
}
