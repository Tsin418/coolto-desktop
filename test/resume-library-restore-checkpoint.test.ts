import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from
  "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeLibraryService } from
  "../src/desktop/main/resume-library/resume-library-service.js";
import { appendDraftCheckpoint } from "../src/resume/draft/projection.js";
import type { LocalResumeDraft } from "../src/resume/draft/types.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";

const artifactId = "22222222-2222-4222-8222-222222222222";
const codec = {
  encode: (value: string) => Buffer.from(value, "utf8"),
  decode: (value: Uint8Array) => Buffer.from(value).toString("utf8"),
};

function workspace(revision: number, version: string): ResumeWorkspace {
  return {
    revision,
    sourceSnapshot: { jd: { id: "jd-1", title: `JD ${version}` } },
    structure: { version },
  } as unknown as ResumeWorkspace;
}

/** A draft whose only checkpoint is at revision 3 while the head moved on to 5. */
function editedDraft(): LocalResumeDraft {
  const base: LocalResumeDraft = {
    schemaVersion: "local-resume-draft-v1",
    artifactId,
    ownerId: "owner-1",
    conversationIds: ["conversation-1"],
    title: "JD old",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    workspace: workspace(3, "old"),
    checkpoints: [],
    pendingChange: null,
    cloudLink: null,
  };
  const checkpointed = appendDraftCheckpoint(base, "generated", "完成生成");
  return { ...checkpointed, title: "JD new", workspace: workspace(5, "new") };
}

async function withLibrary(
  run: (repo: ResumeDraftFileRepository, service: ResumeLibraryService) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-library-restore-"));
  try {
    const repo = new ResumeDraftFileRepository("owner-1", directory, codec);
    await run(repo, new ResumeLibraryService({} as never, repo));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("restoring an older checkpoint becomes a new head revision", async () => {
  await withLibrary(async (repo, service) => {
    const draft = editedDraft();
    await repo.save(draft);
    const checkpoint = draft.checkpoints[0]!;

    const restored = await service.restoreCheckpoint(artifactId, checkpoint.id);

    const stored = await repo.get(artifactId);
    assert.equal(stored.workspace.revision, 6);
    assert.deepEqual(stored.workspace.structure, { version: "old" });
    assert.equal(stored.title, "JD old");
    assert.equal(stored.pendingChange, null);
    assert.equal(stored.checkpoints.length, 2);
    assert.equal(stored.checkpoints[1]?.reason, "restored");
    assert.equal(stored.checkpoints[1]?.label, "恢复：完成生成");
    assert.equal(stored.checkpoints[1]?.workspace.revision, 6);
    assert.deepEqual(restored, stored);
  });
});

test("restore waits for an in-flight draft operation and builds on its result", async () => {
  await withLibrary(async (repo, service) => {
    const draft = editedDraft();
    await repo.save(draft);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let entered!: () => void;
    const holding = new Promise<void>((resolve) => { entered = resolve; });
    const agentEdit = repo.withArtifactOperationLock(artifactId, async () => {
      entered();
      await gate;
      const current = await repo.get(artifactId);
      await repo.save({ ...current, workspace: workspace(6, "agent") });
    });
    await holding;
    const restore = service.restoreCheckpoint(artifactId, draft.checkpoints[0]!.id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await agentEdit;
    await restore;

    const stored = await repo.get(artifactId);
    assert.equal(stored.workspace.revision, 7);
    assert.deepEqual(stored.workspace.structure, { version: "old" });
  });
});

test("restoring an unknown checkpoint still reports it as missing", async () => {
  await withLibrary(async (repo, service) => {
    await repo.save(editedDraft());
    await assert.rejects(
      service.restoreCheckpoint(artifactId, "missing-checkpoint"),
      /检查点 missing-checkpoint 不存在/u,
    );
    assert.equal((await repo.get(artifactId)).workspace.revision, 5);
  });
});
