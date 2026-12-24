import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { draftHead } from "../src/desktop/main/resume-drafts/draft-content.js";
import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import type { ResumeDraftCodec } from "../src/resume/draft/types.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// AI writes carry the draft head they started from; a manual edit, restore or Accept that
// landed meanwhile must never be overwritten silently or rolled back by Reject.
const codec: ResumeDraftCodec = {
  encode: (value) => new TextEncoder().encode(value),
  decode: (value) => new TextDecoder().decode(value),
};
const USER_TEXT = "基于已有访谈记录整理需求，并保留原始事实引用";
const AI_TEXT = "使用 Python 清洗运营数据产品并输出周度报表。";
const CONFLICT = /你刚才改过这份简历，助手这次的修改没有写进去/u;

function bulletTexts(workspace: ResumeWorkspace): string[] {
  return workspace.structure.sections.flatMap((section) => section.items)
    .flatMap((item) => item.bullets).map((bullet) => bullet.text);
}

async function withDrafts(
  run: (context: Awaited<ReturnType<typeof setup>>) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-draft-stale-base-"));
  try {
    await run(await setup(directory));
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function setup(directory: string) {
  const editor = new ResumeManualEditor(new FixtureResumeCompiler());
  const repository = new ResumeDraftFileRepository("user-1", directory, codec);
  const drafts = new ResumeDraftService("user-1", repository);
  const editing = new ResumeDraftEditingService(drafts, editor);
  const { ready } = await createReadySaveFixture();
  const created = await drafts.syncWorkspace({ conversationId: "c1", workspace: ready });
  const bulletId = ready.structure.sections.flatMap((section) => section.items)
    .flatMap((item) => item.bullets)[0]!.id;
  const target = { type: "bullet" as const, bulletId };
  const manualEdit = () => editing.edit({
    artifactId: created.draft.artifactId, target, text: USER_TEXT, createCheckpoint: false,
  });
  const aiEdit = (base: ResumeWorkspace, text = AI_TEXT) => editor.edit(base, target, text);
  return {
    directory, repository, drafts, ready, manualEdit, aiEdit,
    artifactId: created.draft.artifactId,
  };
}

test("an agent sync refuses to overwrite a manual edit autosaved while it worked", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, manualEdit, aiEdit }) => {
    await manualEdit();
    // The agent's in-memory workspace is still based on the synced revision R, so its next
    // patch is R+1 as well: equal revisions used to overwrite the manual edit.
    const agentNext = await aiEdit(ready);
    await assert.rejects(
      drafts.syncWorkspace({ conversationId: "c1", artifactId, workspace: agentNext }),
      CONFLICT,
    );
    assert.ok(bulletTexts((await drafts.get(artifactId)).workspace).includes(USER_TEXT));
  });
});

test("an agent sync that jumps past the manual edit's revision is refused too", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, manualEdit, aiEdit }) => {
    await manualEdit();
    const twoPatches = await aiEdit(await aiEdit(ready), `${AI_TEXT}并复核口径。`);
    await assert.rejects(
      drafts.syncWorkspace({ conversationId: "c1", artifactId, workspace: twoPatches }),
      CONFLICT,
    );
    assert.ok(bulletTexts((await drafts.get(artifactId)).workspace).includes(USER_TEXT));
  });
});

test("without a recorded base, an equal-revision sync with other content is refused", async () => {
  await withDrafts(async ({ repository, ready, artifactId, manualEdit, aiEdit }) => {
    await manualEdit();
    // A fresh service (e.g. after a restart) has no head recorded for this draft.
    const restarted = new ResumeDraftService("user-1", repository);
    await assert.rejects(
      restarted.syncWorkspace({ conversationId: "c1", artifactId, workspace: await aiEdit(ready) }),
      CONFLICT,
    );
  });
});

test("an explicit base that no longer matches the draft on disk is refused", async () => {
  await withDrafts(async ({ repository, ready, artifactId, manualEdit, aiEdit }) => {
    const base = draftHead((await repository.get(artifactId)).workspace);
    await manualEdit();
    // Two agent patches outrun the manual edit's revision, so only the base can tell.
    const restarted = new ResumeDraftService("user-1", repository);
    const proposed = await aiEdit(await aiEdit(ready), `${AI_TEXT}并复核口径。`);
    await assert.rejects(
      restarted.syncWorkspace({ conversationId: "c1", artifactId, workspace: proposed, base }),
      CONFLICT,
    );
    assert.ok(bulletTexts((await repository.get(artifactId)).workspace).includes(USER_TEXT));
  });
});

test("an AI edit proposed on a stale base is refused and Reject cannot erase the manual edit", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, manualEdit, aiEdit }) => {
    const base = structuredClone(ready);
    await manualEdit();
    await assert.rejects(
      drafts.proposeChange({ artifactId, base, proposed: await aiEdit(base), summary: "AI 修改" }),
      CONFLICT,
    );
    const final = await drafts.get(artifactId);
    assert.equal(final.pendingChange, null);
    assert.ok(bulletTexts(final.workspace).includes(USER_TEXT));
  });
});

test("an accepted AI change is not re-proposed by the end-of-run proposeChange", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, aiEdit }) => {
    const base = structuredClone(ready);
    const proposed = await aiEdit(base);
    await drafts.proposeChange({ artifactId, base, proposed, summary: "AI 修改" });
    await drafts.acceptPendingChange(artifactId);
    const accepted = await drafts.get(artifactId);
    await drafts.proposeChange({ artifactId, base, proposed, summary: "AI 修改" });
    const final = await drafts.get(artifactId);
    assert.equal(final.pendingChange, null, "accepted change re-appeared; Reject would revert it");
    assert.deepEqual(final.workspace, accepted.workspace);
  });
});

test("one AI run may refine its pending proposal from the same base", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, aiEdit }) => {
    const base = structuredClone(ready);
    const first = await aiEdit(base);
    await drafts.proposeChange({ artifactId, base, proposed: first, summary: "AI 修改" });
    const second = await aiEdit(first, `${AI_TEXT}并复核口径。`);
    await drafts.proposeChange({ artifactId, base, proposed: second, summary: "AI 修改" });
    const pending = await drafts.get(artifactId);
    assert.equal(pending.workspace.revision, second.revision);
    assert.equal(pending.pendingChange?.base.revision, base.revision);
    const rejected = await drafts.rejectPendingChange(artifactId);
    assert.deepEqual(bulletTexts(rejected.workspace), bulletTexts(base));
  });
});

// The next message starts from the text on screen, which already holds the undecided change.
test("a second AI change on top of an undecided one leaves both to the user", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, aiEdit }) => {
    const base = structuredClone(ready);
    const first = await aiEdit(base);
    await drafts.proposeChange({ artifactId, base, proposed: first, summary: "AI 修改" });
    const second = await aiEdit(first, `${AI_TEXT}并复核口径。`);
    await drafts.proposeChange({ artifactId, base: first, proposed: second, summary: "AI 修改" });
    const { pendingChange } = await drafts.get(artifactId);
    assert.equal(pendingChange?.base.revision, base.revision);
    assert.ok(pendingChange!.changedBulletIds.length > 0);
    const rejected = await drafts.rejectPendingChange(artifactId);
    assert.deepEqual(bulletTexts(rejected.workspace), bulletTexts(base), "the undecided change was never accepted");
  });
});

// One message makes the agent write several times. With an undecided change in the draft, the second
// write was taken for somebody else's edit, and the whole answer failed.
test("a run on top of an undecided change may write more than once", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, aiEdit }) => {
    const base = structuredClone(ready);
    const first = await aiEdit(base);
    await drafts.proposeChange({ artifactId, base, proposed: first, summary: "AI 修改" });
    const second = await aiEdit(first, `${AI_TEXT}并复核口径。`);
    await drafts.proposeChange({ artifactId, base: first, proposed: second, summary: "AI 修改" });
    const third = await aiEdit(second, `${AI_TEXT}并整理复核记录。`);
    await drafts.proposeChange({ artifactId, base: first, proposed: third, summary: "AI 修改" });
    assert.equal((await drafts.get(artifactId)).workspace.revision, third.revision);
    // A run that started before these writes is still refused.
    await assert.rejects(drafts.proposeChange({
      artifactId, base: second, proposed: await aiEdit(second, `${AI_TEXT}并归档。`), summary: "AI 修改",
    }), CONFLICT);
    const rejected = await drafts.rejectPendingChange(artifactId);
    assert.deepEqual(bulletTexts(rejected.workspace), bulletTexts(base), "Reject undoes all of it");
  });
});

test("an agent sync continuing from its own last write still saves", async () => {
  await withDrafts(async ({ drafts, ready, artifactId, aiEdit }) => {
    const next = await aiEdit(ready);
    const synced = await drafts.syncWorkspace({ conversationId: "c1", artifactId, workspace: next });
    assert.equal(synced.draft.workspace.revision, next.revision);
    const after = await aiEdit(next, `${AI_TEXT}并复核口径。`);
    const again = await drafts.syncWorkspace({ conversationId: "c1", artifactId, workspace: after });
    assert.equal(again.draft.workspace.revision, after.revision);
  });
});
