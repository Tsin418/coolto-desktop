import assert from "node:assert/strict";
import test, { after } from "node:test";

import { activateReferencedDraft } from "../src/desktop/main/agent-prompt-draft-activation.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { createPreferenceSnapshot } from "../src/desktop/main/preference/preference-sync-mapping.js";
import { resolveResumeProfilePreferenceContext } from "../src/desktop/main/profile-preference-context.js";
import type { PreferenceMutationInputV1 } from "../src/preference/types.js";
import { ResumeSourceSnapshotError } from "../src/resume/source-snapshot.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

after(() => setLocale("zh-CN"));

// Found in the running app: every message sent about the resume in the panel failed with
// "当前简历引用已漂移", because the version of the local profile got lost on the way.
async function activate(options: { localVersion?: number; memoryRevision?: number; build?: () => Promise<unknown> } = {}) {
  const { ready } = await createReadySaveFixture();
  const workspace = { ...structuredClone(ready), profilePreferenceBinding: {
    profileEntityVersion: 0, profileLocalVersion: 3, preferenceResolutionHash: "a".repeat(64), targetFingerprint: null,
    explainability: { appliedKeys: [], overriddenCount: 0, conflictCount: 0 },
  } };
  const same = async () => ({ sourceFingerprint: workspace.sourceSnapshot.sourceFingerprint });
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
  const drafts = { get: async () => ({ artifactId: "draft-1", workspace }) };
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

test("a changed profile, experience or job is explained with a way to go on", async () => {
  const cases = [
    { localVersion: 4 },
    { build: async () => ({ sourceFingerprint: "other", experiences: [] }) },
    { build: async () => { throw new Error("经历 01a29e31-2cb8-7ef0-9f80-0c0d3a2cda56 不存在"); } },
    { build: async () => { throw new Error("JD 01a29e31-2cb8-7ef0-9f80-0c0d3a2cda56 不存在"); } },
    { build: async () => { throw new ResumeSourceSnapshotError("inactive_experience", "Experience work-1 is missing or inactive."); } },
  ];
  for (const options of cases) {
    const error = await activate(options).then(() => undefined, (reason: Error) => reason);
    assert.match(error?.message ?? "", /已有改动[\s\S]*预览里手动修改[\s\S]*重新生成/u);
    assert.doesNotMatch(error!.message, /漂移|workspace|Experience|JD/u);
    setLocale("en-US");
    assert.doesNotMatch(translate(error!.message), /\p{Script=Han}/u);
    setLocale("zh-CN");
  }
});

test("a failure that is not about the resume keeps its own message", async () => {
  await assert.rejects(activate({ build: async () => { throw new Error("磁盘读取失败"); } }), /磁盘读取失败/u);
});

// Found in the running app: "开始新对话" keeps the resume, and every message in the new chat was then
// refused because the hash of the preferences contains the id of the conversation.
test("a draft can be edited by chat in another conversation than the one it was written in", async () => {
  const tone = createPreferenceSnapshot("owner", "p1", {
    key: "resume.tone", value: "direct", scope: { kind: "global" }, priority: 50,
  } as PreferenceMutationInputV1, "2026-01-01T00:00:00.000Z");
  const resolve = (conversationId: string, preferences: unknown[]) => resolveResumeProfilePreferenceContext(
    "owner", conversationId, { getUserProfile: async () => ({ careerTargets: [], entityVersion: 1 }) },
    { listPreferences: async () => preferences } as never);
  const open = async (preferences: unknown[]) => {
    const { resolution: _resolution, resumeDefaults: _defaults, ...binding } = await resolve("chat-1", []);
    const { ready } = await createReadySaveFixture();
    const workspace = { ...structuredClone(ready), profilePreferenceBinding: binding };
    const build = async () => ({ sourceFingerprint: workspace.sourceSnapshot.sourceFingerprint });
    const context = {
      sourceBuilder: { build, buildGeneral: build }, resumeReader: {},
      workspaceStore: new ResumeWorkspaceStore(), artifactIdByCandidate: new Map<string, string>(),
      refreshProfilePreferenceContext: async () => {
        const now = await resolve("chat-2", preferences);
        return { profileVersion: now.profileEntityVersion, targetFingerprint: now.targetFingerprint,
          resolutionHash: now.preferenceResolutionHash, resolution: now.resolution };
      },
    };
    await activateReferencedDraft(context as never, { get: async () => ({ artifactId: "draft-1", workspace }) } as never, "draft-1");
  };
  await open([]);
  assert.equal((await resolve("chat-1", [tone])).resolution.applied.length, 1, "the preference of this test is valid");
  await assert.rejects(open([tone]), /已有改动/u);
});
