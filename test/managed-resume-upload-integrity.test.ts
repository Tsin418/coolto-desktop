import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { ManagedResumeUploadService } from
  "../src/desktop/main/agent-task/managed-resume-upload-service.js";
import { ResumePdfExportError } from "../src/resume/export/errors.js";
import type { ResumeStructure } from "../src/resume/types.js";

const STRUCTURE: ResumeStructure = {
  language: "en-US",
  contact: { name: "Alex Chen", email: null, phone: null, location: null },
  sections: [],
};

async function createService(root: string, ...options: unknown[]) {
  const harness = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await harness.tasks.create("conversation", "Apply with Resume");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["browser.write", "task.lifecycle"],
    jobCriteria: { loopKind: "resume_job_apply" },
    assetPolicy: {
      resumeId: "resume-1", resumeTitle: "Backend Resume",
      resumeContentHash: "a".repeat(64), submissionMode: "confirm_each",
    },
    answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be7.2",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const uploads: string[] = [];
  const Service = ManagedResumeUploadService as unknown as new (...args: unknown[]) =>
    ManagedResumeUploadService;
  const service = new Service(
    root, "https://qa.example", "owner", harness,
    { getResume: async () => ({
      id: "resume-1", title: "Backend Resume", status: "active", qualityStatus: "passed",
      contentHash: "a".repeat(64), structured: STRUCTURE,
    }) },
    { compileForPdf: async () => ({
      // Qualified layout, but not a PDF with the resume's text in it.
      result: { qualified: true, pageCount: 1 }, pdf: new Uint8Array([37, 80, 68, 70]),
    }) },
    { uploadFile: async (_fillId: string, paths: readonly string[]) => {
      uploads.push(paths[0]!);
      return { cancelled: false, filenames: ["Backend Resume.pdf"] };
    } },
    ...options,
  );
  return { service, uploads };
}

async function stagedFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

test("the agent's resume upload refuses a PDF that fails the export integrity check", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-upload-integrity-"));
  try {
    const { service, uploads } = await createService(root);
    await assert.rejects(
      service.upload("conversation", "resume-file"),
      /PDF 未通过完整性校验/u,
    );
    assert.deepEqual(uploads, []);
    assert.deepEqual(await stagedFiles(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the upload checks the compiled PDF against the frozen structure, like the manual export", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-upload-integrity-"));
  try {
    const seen: Array<{ pdf: number[]; structure: unknown }> = [];
    const { service, uploads } = await createService(root, {
      verifyIntegrity: async (pdf: Uint8Array, structure: unknown) => {
        seen.push({ pdf: [...pdf], structure });
        throw new ResumePdfExportError(
          "resume_pdf_integrity_failed",
          "PDF postflight failed: pdf_text_missing:2024.01",
        );
      },
    });
    const failure = await service.upload("conversation", "resume-file").catch((error) => error);
    assert.ok(failure instanceof Error);
    assert.match(failure.message, /PDF 未通过完整性校验/u);
    assert.ok(failure.cause instanceof ResumePdfExportError);
    assert.deepEqual(seen, [{ pdf: [37, 80, 68, 70], structure: STRUCTURE }]);
    assert.deepEqual(uploads, []);
    assert.deepEqual(await stagedFiles(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
