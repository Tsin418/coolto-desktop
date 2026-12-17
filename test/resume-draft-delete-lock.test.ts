import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import { ResumeLibraryService } from "../src/desktop/main/resume-library/resume-library-service.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import type { ResumeCompiler } from "../src/resume/workspace/compiler-port.js";
import type { ResumeDraftCodec } from "../src/resume/draft/types.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Library delete must serialize with in-flight draft operations; an edit still compiling
// when the user deletes the draft must not write the old draft back afterwards.
const codec: ResumeDraftCodec = {
  encode: (value) => new TextEncoder().encode(value),
  decode: (value) => new TextDecoder().decode(value),
};
const EDITED = "基于已有访谈记录整理需求，并保留原始事实引用";

async function withDraft(
  run: (input: {
    directory: string;
    repository: ResumeDraftFileRepository;
    drafts: ResumeDraftService;
    artifactId: string;
    bulletId: string;
  }) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-draft-delete-"));
  try {
    const repository = new ResumeDraftFileRepository("user-1", directory, codec);
    const drafts = new ResumeDraftService("user-1", repository);
    const { ready } = await createReadySaveFixture();
    const created = await drafts.syncWorkspace({ conversationId: "c1", workspace: ready });
    const bulletId = ready.structure.sections.flatMap((section) => section.items)
      .flatMap((item) => item.bullets)[0]!.id;
    await run({ directory, repository, drafts, artifactId: created.draft.artifactId, bulletId });
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

test("deleting a draft while an edit is compiling does not resurrect it", async () => {
  await withDraft(async ({ directory, repository, drafts, artifactId, bulletId }) => {
    const compiler = new FixtureResumeCompiler();
    const compiling = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const slowCompiler: ResumeCompiler = {
      compile: async (structure) => {
        compiling.resolve();
        await release.promise;
        return compiler.compile(structure);
      },
    };
    const editing = new ResumeDraftEditingService(drafts, new ResumeManualEditor(slowCompiler));
    // resume-drafts:edit runs inside the artifact operation lock.
    const edit = drafts.withArtifactOperationLock(artifactId, () => editing.edit({
      artifactId, target: { type: "bullet", bulletId }, text: EDITED, createCheckpoint: false,
    }));
    await compiling.promise;
    const deleting = new ResumeLibraryService({} as never, repository).deleteLocalDraft(artifactId);
    release.resolve();
    await Promise.allSettled([edit]);
    await deleting;

    assert.deepEqual((await drafts.list()).map((draft) => draft.artifactId), []);
    assert.deepEqual(await readdir(directory), []);
  });
});

test("a save that was already holding the deleted draft cannot recreate it", async () => {
  await withDraft(async ({ directory, repository, drafts, artifactId }) => {
    const stale = await drafts.get(artifactId);
    await new ResumeLibraryService({} as never, repository).deleteLocalDraft(artifactId);
    await assert.rejects(
      drafts.save({ ...stale, updatedAt: new Date().toISOString() }),
      /已删除/u,
    );
    await assert.rejects(drafts.get(artifactId), /不存在/u);
    assert.deepEqual(await readdir(directory), []);
  });
});

test("deleting a missing draft stays a no-op", async () => {
  await withDraft(async ({ repository, artifactId }) => {
    await repository.delete(artifactId);
    await repository.delete(artifactId);
    await assert.rejects(repository.get(artifactId), /不存在/u);
  });
});
