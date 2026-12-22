import assert from "node:assert/strict";
import test from "node:test";

import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { registerResumeDraftIpc } from "../src/desktop/main/resume-drafts/resume-draft-ipc.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { LocalResumeDraft } from "../src/resume/draft/types.js";
import { createRevisionDeliveryManifest } from "../src/resume/workspace/revision-delivery-contract.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const STALE = new Error("Resume delivery is stale: candidate, revision, structure, or compile measurement changed");

/** A draft measured by an earlier version, and the app as it measures it today. */
async function exporting(today: (stored: ResumeCompileResult) => ResumeCompileResult) {
  const { ready } = await createReadySaveFixture();
  let draft: LocalResumeDraft = createLocalResumeDraft({
    ownerId: "user-1", conversationId: "conversation-1", workspace: ready,
    artifactId: "11111111-1111-4111-8111-111111111111",
  });
  const drafts = {
    get: async () => structuredClone(draft),
    save: async (value: LocalResumeDraft) => { draft = structuredClone(value); },
    withArtifactOperationLock: (_id: string, task: () => Promise<unknown>) => task(),
  };
  const editor = new ResumeManualEditor({
    compile: async () => today(structuredClone(ready.compileResult)),
  } as never);
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  registerResumeDraftIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    async () => ({
      resumeDrafts: drafts,
      resumeDraftEditing: new ResumeDraftEditingService(drafts as never, editor),
      resumePdfExports: { exportPdf: async () => { throw STALE; } },
    }) as never);
  const run = () => handlers.get("resume-drafts:export-pdf")!({}, {
    artifactId: draft.artifactId, expectedRevision: ready.revision,
    deliveryManifest: createRevisionDeliveryManifest(ready, "preview"),
  });
  return { ready, run, current: () => draft };
}

// The app update changed the layout by a hair. No draft from before could be exported again, and
// "reopen it" did not help: nothing ever measured an unchanged draft a second time.
test("a draft measured by an earlier version is measured again instead of refusing every export", async () => {
  const { ready, run, current } = await exporting((stored) => ({ ...stored, usageRatio: stored.usageRatio + 0.001 }));
  assert.deepEqual(await run(), { status: "remeasured" });
  const { workspace, checkpoints } = current();
  assert.equal(workspace.revision, ready.revision + 1);
  assert.equal(workspace.compileObservedRevision, workspace.revision);
  assert.equal(workspace.compileResult.usageRatio, ready.compileResult.usageRatio + 0.001);
  assert.deepEqual(workspace.structure.sections, ready.structure.sections, "the text stays the same");
  assert.deepEqual(workspace.bindings, ready.bindings);
  assert.equal(checkpoints.length, 0, "measuring is not a version of the user's");
});

test("an export that fails for any other reason still reports it and changes nothing", async () => {
  const { ready, run, current } = await exporting((stored) => ({ ...stored, observedAt: "2030-01-01T00:00:00.000Z" }));
  await assert.rejects(run(), /stale/u);
  assert.equal(current().workspace.revision, ready.revision);
});
