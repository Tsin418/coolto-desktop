import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { ManagedResumeUploadService } from
  "../src/desktop/main/agent-task/managed-resume-upload-service.js";

const windowsOnly = { skip: process.platform === "win32" ? false : "Windows MAX_PATH" };
// 120 characters: the longest title resumePdfFilename keeps.
const LONG_TITLE = "Senior Frontend Engineer Resume for ByteDance Web Infrastructure " +
  "Team Application Final Version v30 Updated Edition 2026";

async function createService(root: string, title: string) {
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
      resumeId: "resume-1", resumeTitle: title,
      resumeContentHash: "a".repeat(64), submissionMode: "confirm_each",
    },
    answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be7.2",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const uploads: string[] = [];
  const service = new ManagedResumeUploadService(
    root, "https://qa.example", "owner", harness,
    { getResume: async () => ({
      id: "resume-1", title, status: "active", qualityStatus: "passed",
      contentHash: "a".repeat(64), structured: { language: "en", contact: null, sections: [] },
    }) } as never,
    { compileForPdf: async () => ({
      result: { qualified: true, pageCount: 1 }, pdf: new Uint8Array([37, 80, 68, 70]),
    }) } as never,
    { uploadFile: async (_fillId: string, paths: readonly string[]) => {
      uploads.push(paths[0]!);
      return { cancelled: false, filenames: [basename(paths[0]!)] };
    } } as never,
    // The 4-byte stand-in PDF cannot pass the real integrity check.
    { verifyIntegrity: async () => ({}) as never },
  );
  return { service, task, uploads };
}

async function paddedRoot(base: string, length: number): Promise<string> {
  const pad = length - base.length - 1;
  assert.ok(pad > 0, "temp dir shorter than the simulated upload root");
  const root = join(base, "r".repeat(pad));
  await mkdir(root, { recursive: true });
  return root;
}

test("managed uploads stage under a short task folder that expiry and task cleanup remove", async () => {
  const root = await mkdtemp(join(tmpdir(), "coolto-upload-short-"));
  try {
    const { service, task, uploads } = await createService(root, "Backend Resume");
    await service.upload("conversation", "resume-file");
    const folder = basename(dirname(uploads[0]!));
    assert.notEqual(folder, task.id);
    assert.ok(folder.length <= 12, folder);
    const legacyFromOldVersion = join(dirname(dirname(uploads[0]!)), task.id);
    await mkdir(legacyFromOldVersion, { recursive: true });
    await service.cleanupTask(task.id);
    await assert.rejects(access(uploads[0]!));
    await assert.rejects(access(legacyFromOldVersion));

    await service.upload("conversation", "resume-file");
    const legacy = join(dirname(dirname(uploads[1]!)), task.id);
    await mkdir(legacy, { recursive: true });
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1_000);
    await utimes(dirname(uploads[1]!), old, old);
    await utimes(legacy, old, old);
    await service.cleanupExpired();
    await assert.rejects(access(dirname(uploads[1]!)));
    await assert.rejects(access(legacy));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a long Resume title in a long Windows profile stays within MAX_PATH", windowsOnly, async () => {
  // C:\Users\<20-character user>\AppData\Roaming\Coolto\managed-resume-uploads
  const base = join(tmpdir(), `coolto-upload-max-${process.pid}`);
  try {
    const { service, uploads } = await createService(await paddedRoot(base, 75), LONG_TITLE);
    const result = await service.upload("conversation", "resume-file");
    assert.equal(result.filename, `${LONG_TITLE}.pdf`);
    assert.ok(uploads[0]!.length <= 259, `upload path is ${uploads[0]!.length} characters`);
  } finally {
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("an upload path still past MAX_PATH reaches the browser in \\\\?\\ form", windowsOnly, async () => {
  const base = join(tmpdir(), `coolto-upload-over-${process.pid}`);
  try {
    const { service, task, uploads } = await createService(await paddedRoot(base, 100), LONG_TITLE);
    await service.upload("conversation", "resume-file");
    assert.ok(uploads[0]!.startsWith("\\\\?\\"), uploads[0]);
    assert.equal(basename(uploads[0]!), `${LONG_TITLE}.pdf`);
    assert.deepEqual([...await readFile(uploads[0]!)], [37, 80, 68, 70]);
    await service.cleanupTask(task.id);
    await assert.rejects(access(uploads[0]!));
  } finally {
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
});
