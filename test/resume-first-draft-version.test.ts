import assert from "node:assert/strict";
import test from "node:test";

import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { LocalResumeDraft } from "../src/resume/draft/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// A draft gets the version "完成生成" when it passes every gate. A below-standard draft never
// does, so its first text was lost with the first change.
const OWNER = "00000000-0000-4000-8000-000000000001";
const ID = "00000000-0000-4000-8000-000000000003";

async function harness(change: (draft: LocalResumeDraft) => LocalResumeDraft = (draft) => draft) {
  const { ready } = await createReadySaveFixture();
  let stored = change(createLocalResumeDraft({ ownerId: OWNER, conversationId: OWNER, artifactId: ID, workspace: ready }));
  const repository = {
    get: async () => structuredClone(stored),
    save: async (draft: LocalResumeDraft) => { stored = structuredClone(draft); },
    withArtifactOperationLock: async <T>(_id: string, task: () => Promise<T>) => task(),
  };
  const drafts = new ResumeDraftService(OWNER, repository as never);
  const next = (workspace: typeof ready) => ({ ...structuredClone(workspace), revision: workspace.revision + 1 });
  const editing = new ResumeDraftEditingService(drafts, {
    edit: async (workspace: typeof ready) => next(workspace),
    setLineSpacing: async (workspace: typeof ready) => next(workspace),
  } as never);
  return { ready, editing, next, versions: () => stored.checkpoints.map(({ label, workspace }) => [label, workspace.revision]) };
}

test("the first change by hand, of the spacing or by the AI keeps the first draft as a version", async () => {
  const edit = await harness();
  const { revision } = edit.ready;
  await edit.editing.edit({ artifactId: ID, target: {} as never, text: "x", createCheckpoint: false });
  assert.deepEqual(edit.versions(), [["生成的初稿", revision]]);
  await edit.editing.edit({ artifactId: ID, target: {} as never, text: "y" });
  assert.deepEqual(edit.versions(), [["生成的初稿", revision], ["手动修改", revision + 2]], "only once");

  const spacing = await harness();
  await spacing.editing.setLineSpacing({ artifactId: ID, expectedRevision: revision, scalePercent: 105 });
  assert.deepEqual(spacing.versions(), [["生成的初稿", revision], ["调整行间距", revision + 1]]);

  // As stored: while a change waits for the decision the draft already shows the proposed text.
  const accept = await harness((draft) => {
    const proposed = { ...draft.workspace, revision: draft.workspace.revision + 1 };
    return { ...draft, workspace: proposed, pendingChange: { id: "p", createdAt: "2026-07-01T00:00:00Z", summary: "s",
      changedBulletIds: [], base: draft.workspace, proposed } };
  });
  await accept.editing.accept(ID);
  assert.deepEqual(accept.versions(), [["生成的初稿", revision], ["接受 AI 修改", revision + 1]]);
});
