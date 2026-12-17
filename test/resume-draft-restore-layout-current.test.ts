import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import { ResumeLibraryService } from "../src/desktop/main/resume-library/resume-library-service.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import { appendDraftCheckpoint } from "../src/resume/draft/projection.js";
import type { LocalResumeDraft, ResumeDraftCodec } from "../src/resume/draft/types.js";
import { buildDraftPdfExportPayload } from "../src/resume/export/draft-export.js";
import { resumeGenerationReadiness } from "../src/resume/workspace/generation-readiness.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Restoring gives the checkpoint content a new head revision. A checkpoint that was measured
// at its own revision is still measured (same content), so it must stay exportable.
const codec: ResumeDraftCodec = {
  encode: (value) => new TextEncoder().encode(value),
  decode: (value) => new TextDecoder().decode(value),
};
const EDITED = "基于已有访谈记录整理需求，并保留原始事实引用";
type RestoreVia = "resume-drafts:restore" | "library:restore-checkpoint";

async function withEditedDraft(
  run: (input: {
    repository: ResumeDraftFileRepository;
    drafts: ResumeDraftService;
    restore: (via: RestoreVia, checkpointId: string) => Promise<LocalResumeDraft>;
    draft: LocalResumeDraft;
  }) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-restore-layout-"));
  try {
    const repository = new ResumeDraftFileRepository("user-1", directory, codec);
    const drafts = new ResumeDraftService("user-1", repository);
    const editing = new ResumeDraftEditingService(
      drafts, new ResumeManualEditor(new FixtureResumeCompiler()),
    );
    const { ready } = await createReadySaveFixture();
    const created = await drafts.syncWorkspace({ conversationId: "c1", workspace: ready });
    const artifactId = created.draft.artifactId;
    const bulletId = ready.structure.sections.flatMap((section) => section.items)
      .flatMap((item) => item.bullets)[0]!.id;
    await editing.edit({ artifactId, target: { type: "bullet", bulletId }, text: EDITED });
    const restore = async (via: RestoreVia, checkpointId: string) => {
      if (via === "resume-drafts:restore") await editing.restore({ artifactId, checkpointId });
      else await new ResumeLibraryService({} as never, repository).restoreCheckpoint(artifactId, checkpointId);
      return drafts.get(artifactId);
    };
    await run({ repository, drafts, restore, draft: await drafts.get(artifactId) });
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

for (const via of ["resume-drafts:restore", "library:restore-checkpoint"] as const) {
  test(`restoring a measured "generated" checkpoint (${via}) keeps the head exportable`, async () => {
    await withEditedDraft(async ({ restore, draft }) => {
      const generated = draft.checkpoints.find((checkpoint) => checkpoint.reason === "generated")!;
      assert.equal(generated.workspace.compileObservedRevision, generated.workspace.revision);
      const restored = await restore(via, generated.id);
      const workspace = restored.workspace;
      assert.equal(workspace.revision, draft.workspace.revision + 1);
      assert.equal(workspace.compileObservedRevision, workspace.revision);
      assert.equal(workspace.bestSnapshot.revision, workspace.revision);
      assert.deepEqual(workspace.structure, generated.workspace.structure);
      assert.deepEqual(resumeGenerationReadiness(workspace).blockers.map((item) => item.code), []);
      assert.doesNotThrow(() => buildDraftPdfExportPayload({
        draft: restored, expectedRevision: workspace.revision,
      }));
      assert.equal(restored.checkpoints.at(-1)?.reason, "restored");
      assert.equal(restored.checkpoints.at(-1)?.workspace.revision, workspace.revision);
    });
  });

  test(`restoring an unmeasured checkpoint (${via}) still requires a new measurement`, async () => {
    await withEditedDraft(async ({ repository, restore, draft }) => {
      // A checkpoint taken before its revision was measured must not become "measured".
      const unmeasured = appendDraftCheckpoint({
        ...draft,
        workspace: {
          ...draft.workspace,
          compileObservedRevision: draft.workspace.revision - 1,
        },
      }, "manual_edit", "未测量");
      await repository.save({ ...unmeasured, workspace: draft.workspace });
      const checkpoint = unmeasured.checkpoints.at(-1)!;
      const restored = await restore(via, checkpoint.id);
      assert.equal(restored.workspace.compileObservedRevision, draft.workspace.revision - 1);
      assert.ok(resumeGenerationReadiness(restored.workspace).blockers
        .some((item) => item.code === "layout_not_current"));
    });
  });
}
