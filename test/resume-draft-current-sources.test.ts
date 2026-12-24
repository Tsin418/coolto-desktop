import assert from "node:assert/strict";
import test, { after } from "node:test";

import { resolveResumeProfilePreferenceContext } from "../src/desktop/main/profile-preference-context.js";
import { draftWithCurrentSources } from "../src/desktop/main/resume-drafts/draft-source-refresh.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { LocalResumeDraft } from "../src/resume/draft/types.js";
import { withSourceProfile } from "../src/resume/source-changes.js";
import { ResumeSourceSnapshotError } from "../src/resume/source-snapshot.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

after(() => setLocale("zh-CN"));

type Snapshot = any;

/** A saved draft, and the data of the user as the assistant finds it on the next message. */
async function open(change: (current: Snapshot) => unknown, prepare?: (draft: LocalResumeDraft) => LocalResumeDraft) {
  const { ready } = await createReadySaveFixture();
  // As an older version saved it: the hash belongs to the conversation it was written in.
  const binding = (conversationId: string) => resolveResumeProfilePreferenceContext("owner", conversationId,
    { getUserProfile: async () => ({ careerTargets: [], entityVersion: 1 }) },
    { listPreferences: async () => [] } as never);
  const { preferenceDecisionHash: _new, ...legacy } = await binding("chat-1");
  const workspace = { ...structuredClone(ready), profilePreferenceBinding: legacy } as ResumeWorkspace;
  let draft = createLocalResumeDraft({ ownerId: "owner", conversationId: "chat-1", workspace, artifactId: "draft-1" });
  if (prepare) draft = prepare(draft);
  let saves = 0;
  const current: Snapshot = structuredClone(ready.sourceSnapshot);
  const answer = async () => {
    const result = change(current);
    if (result instanceof Error) throw result;
    return { ...current, sourceFingerprint: "now" };
  };
  const result = await draftWithCurrentSources("draft-1", {
    get: async () => structuredClone(draft),
    save: async (value: LocalResumeDraft) => { saves += 1; draft = structuredClone(value); },
    withArtifactOperationLock: (_id: string, task: () => Promise<unknown>) => task(),
  } as never, {
    sourceBuilder: {
      build: answer,
      buildGeneral: async () => ({ ...structuredClone(ready.sourceSnapshot), jd: null }),
      missingPrerequisites: async () => ({ contact: ["phone"], education: false, experiences: false }),
    } as never,
    resumeCompiler: { compile: async () => structuredClone(ready.compileResult) } as never,
    profilePreferenceContext: () => binding("chat-2"),
  }) as any;
  return { ready, result, saves: () => saves, draft: () => draft };
}

test("a new phone number is taken over as a version of its own, and the edit goes on", async () => {
  const { ready, result, draft } = await open((now) => { now.profile.phone = "13911112222"; });
  assert.equal(result.contactUpdated, true);
  const { workspace, checkpoints } = draft();
  assert.equal(workspace.structure.contact?.phone, "13911112222");
  assert.equal(workspace.revision, ready.revision + 1);
  assert.equal(workspace.compileObservedRevision, workspace.revision);
  assert.deepEqual(workspace.structure.sections, ready.structure.sections);
  assert.deepEqual(workspace.sourceSnapshot, withSourceProfile(ready.sourceSnapshot, workspace.sourceSnapshot.profile));
  assert.notEqual(workspace.sourceSnapshot.sourceFingerprint, ready.sourceSnapshot.sourceFingerprint);
  assert.deepEqual(checkpoints.map((item) => item.label), ["生成的初稿", "更新个人信息"]);
  assert.equal(result.draft.workspace.revision, workspace.revision);
});

test("rejecting an undecided change does not bring the old phone number back", async () => {
  const { draft } = await open((now) => { now.profile.phone = "13911112222"; }, (value) => ({ ...value, pendingChange: {
    id: "p", createdAt: value.createdAt, summary: "AI 修改", changedBulletIds: [],
    base: structuredClone(value.workspace), proposed: structuredClone(value.workspace) } }));
  assert.equal(draft().pendingChange?.base.structure.contact?.phone, "13911112222");
  assert.equal(draft().pendingChange?.proposed.structure.contact?.phone, "13911112222");
});

test("without a visible difference no version is made", async () => {
  for (const change of [
    () => undefined,
    (now: Snapshot) => { now.profile.resumeStyle = "direct"; },
    (now: Snapshot) => { now.experiences[0].tags = ["new"]; now.experiences[0].updatedAt = "2030-01-01T00:00:00.000Z"; },
    (now: Snapshot) => new Error(`岗位 ${now.jd.id} 不存在`),
  ]) {
    const { ready, result, saves } = await open(change);
    assert.equal(result.contactUpdated, false);
    assert.equal(result.draft.workspace.revision, ready.revision);
    assert.equal(saves(), 0);
    assert.ok(result.draft.workspace.profilePreferenceBinding.preferenceDecisionHash, "the new hash is taken over");
  }
});

test("a change of the facts is named exactly, in both languages", async () => {
  const work = (now: Snapshot) => now.experiences.find((item: { id: string }) => item.id === "work-1");
  const cases: [change: (now: Snapshot) => unknown, expected: RegExp][] = [
    [(now) => { work(now).content = `不同的内容。${work(now).content}`; }, /^经历「[^」]+」的正文改过。$/u],
    [(now) => { work(now).endDate = "2020-01"; work(now).organization = "新公司"; },
      /^经历「[^」]+」的公司或组织改过。经历「[^」]+」的起止时间改过。$/u],
    [(now) => { now.jd.contentHash = "other"; }, /^岗位「[^」]+」的内容改过。$/u],
    [(now) => { now.experiences.push({ ...now.experiences[0], id: "edu-2", title: "硕士" }); }, /^新增了教育经历「硕士」。$/u],
    [() => new Error("经历 work-1 不存在"), /^经历「[^」]+」已归档、删除或暂时不可用。$/u],
    [() => new ResumeSourceSnapshotError("inactive_experience", "Experience work-1 is missing or inactive."), /已归档、删除/u],
  ];
  for (const [change, expected] of cases) {
    const { result, saves } = await open(change);
    assert.match(result.changes.join(""), expected);
    assert.equal(saves(), 0);
    setLocale("en-US");
    assert.doesNotMatch(translateSentences(result.changes.join("")).replace(/“[^”]*”/gu, ""), /\p{Script=Han}/u);
    setLocale("zh-CN");
  }
});

test("removed contact data is asked for; any other failure keeps its own message", async () => {
  const { result } = await open(() => new ResumeSourceSnapshotError("missing_required_profile_fields", "phone"));
  assert.deepEqual(result, { missingContact: ["phone"] });
  await assert.rejects(open(() => new Error("磁盘读取失败")), /磁盘读取失败/u);
});
