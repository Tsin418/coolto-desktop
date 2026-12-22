import assert from "node:assert/strict";
import test from "node:test";

import { sourceStillSupportsDraft } from "../src/resume/source-additions.js";
import type { ResumeSourceSnapshot } from "../src/resume/source-types.js";
import { createWorkspaceSnapshotBuilder } from "./support/resume-workspace-fixture.js";

// Found in the running app: a fact given in the chat is stored with the experience at once. The
// draft was then treated as outdated by its own fact and could not be changed by chat any more.
const WORK = "使用 Python 清洗运营数据。为 3 个团队建立周度报表。";
const input = { jdId: "jd-1", experienceIds: ["work-1", "tiny-work-1"], template: { templateId: "t", templateVersion: "1" } };
const snapshot = (workContent: string, tinyWorkContent = "负责日常数据整理。") =>
  createWorkspaceSnapshotBuilder({ workContent, tinyWorkContent }).build(input as never) as Promise<ResumeSourceSnapshot>;
/** A new revision, as the experience library writes it. */
const revised = (source: ResumeSourceSnapshot, change: Record<string, unknown> = {}): ResumeSourceSnapshot => ({
  ...source, sourceFingerprint: `${source.sourceFingerprint}-new`,
  experiences: source.experiences.map((item) => item.id === "work-1"
    ? { ...item, revisionId: "rev-new", serverRevisionHash: null, updatedAt: "2026-07-09T00:00:00Z", ...change } : item),
});

test("text added below an experience leaves the draft editable", async () => {
  const saved = await snapshot(WORK);
  assert.equal(sourceStillSupportsDraft(saved, saved, []), true);
  const added = revised(await snapshot(`${WORK}\n\n【用户补充】\n带领 3 名实习生`));
  const fact = [{ experienceId: "work-1", text: "带领 3 名实习生" }];
  assert.equal(sourceStillSupportsDraft(saved, added, fact), true, "the draft uses the fact");
  assert.equal(sourceStillSupportsDraft(saved, added, []), true, "the change was rejected, the fact stays stored");
});

test("every other change still counts as a change", async () => {
  const saved = await snapshot(WORK);
  const refuse = (current: ResumeSourceSnapshot, facts: { experienceId: string; text: string }[] = []) =>
    assert.equal(sourceStillSupportsDraft(saved, current, facts), false);
  refuse(revised(await snapshot("使用 Python 清洗运营数据。")));
  refuse(revised(await snapshot(`补充：${WORK}`)));
  refuse(revised(await snapshot(`${WORK}0`)));
  refuse(revised(await snapshot(WORK)));
  refuse(revised(await snapshot(`${WORK}\n新内容`), { role: "负责人" }));
  refuse({ ...revised(await snapshot(`${WORK}\n新内容`)), jd: { ...saved.jd!, rawText: "另一个岗位" } });
  refuse({ ...revised(await snapshot(`${WORK}\n新内容`)), profile: { ...saved.profile, phone: "1" } });
  refuse({ ...revised(await snapshot(`${WORK}\n新内容`)), experiences: saved.experiences.slice(1) });
  // The fact the draft uses is no longer in the library: the user took it out again.
  refuse(revised(await snapshot(`${WORK}\n别的补充`)), [{ experienceId: "work-1", text: "带领 3 名实习生" }]);
});
