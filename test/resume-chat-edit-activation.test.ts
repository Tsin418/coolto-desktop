import assert from "node:assert/strict";
import test from "node:test";

import { activateReferencedDraft } from "../src/desktop/main/agent-prompt-draft-activation.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Found in the running app: every message sent about the resume in the panel failed with
// "当前简历引用已漂移", because the version of the local profile got lost on the way.
async function activate(options: { localVersion?: number; memoryRevision?: number; build?: () => Promise<unknown> } = {}) {
  const { ready } = await createReadySaveFixture();
  const workspace = { ...structuredClone(ready), profilePreferenceBinding: {
    profileEntityVersion: 0, profileLocalVersion: 3, preferenceResolutionHash: "a".repeat(64), targetFingerprint: null,
    explainability: { appliedKeys: [], overriddenCount: 0, conflictCount: 0 },
  } };
  const same = async () => workspace.sourceSnapshot;
  const build = options.build ?? same;
  const context = {
    sourceBuilder: { build, buildGeneral: build },
    resumeReader: { getResume: async () => { throw new Error("no base"); } },
    workspaceStore: new ResumeWorkspaceStore(), artifactIdByCandidate: new Map<string, string>(),
    refreshProfilePreferenceContext: async () => ({
      profileVersion: 0, profileLocalVersion: options.localVersion ?? 3, resolutionHash: "a".repeat(64), targetFingerprint: null,
      resolution: { applied: [], overridden: [], conflicts: [] },
    }),
  };
  const drafts = { get: async () => ({ artifactId: "draft-1", workspace }),
    withArtifactOperationLock: (_id: string, task: () => Promise<unknown>) => task() };
  if (options.memoryRevision) context.workspaceStore.restore({ ...workspace, revision: options.memoryRevision });
  await activateReferencedDraft(context as never, drafts as never, "draft-1");
  return { context, workspace };
}

test("a draft whose sources did not change can be edited by chat", async () => {
  const { context, workspace } = await activate();
  assert.equal(context.workspaceStore.latest()?.candidateId, workspace.candidateId);
  assert.equal(context.artifactIdByCandidate.get(workspace.candidateId), "draft-1");
});

// The draft moves without the assistant (edit by hand, rejected change, restored version), and the
// assistant's copy moves without the draft (a run that ends without new text). Either way every
// later message failed with "当前 workspace 的 revision 已变化" until the app was restarted.
test("the saved draft counts, not what the previous run left in memory", async () => {
  for (const memoryRevision of [1, 99]) {
    const { context, workspace } = await activate({ memoryRevision });
    assert.equal(context.workspaceStore.latest()?.revision, workspace.revision);
  }
});

test("a failure that is not about the resume keeps its own message", async () => {
  await assert.rejects(activate({ build: async () => { throw new Error("磁盘读取失败"); } }), /磁盘读取失败/u);
});
