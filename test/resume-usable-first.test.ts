import assert from "node:assert/strict";
import test from "node:test";

import { createResumeInteractionStop } from "../src/desktop/main/resume-interaction-stop.js";
import { beginLayoutPolish, endLayoutPolish, isBetterPage, versionToPublish } from "../src/desktop/main/resume-polish-run.js";
import { usedEvidenceIds, assessmentCandidates } from "../src/resume/workspace/evidence-assessment-candidates.js";
import { resumeAgentNextAction } from "../src/resume/workspace/agent-next-action.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { isDeliverable } from "../src/resume/workspace/usable-delivery.js";
import { LITTLE, MUCH, SOME } from "./support/scripted-resume-materials.js";
import { runScriptedGeneration } from "./support/scripted-resume-run.js";

// The same scripted model needed 10, 11 and 15 calls and one question with the old host, which
// went on filling the page and lengthening last lines before it handed the resume over.
const unwritten = (workspace: ResumeWorkspace) => {
  const used = usedEvidenceIds(workspace);
  return assessmentCandidates(workspace).filter(({ evidenceId }) => !used.has(evidenceId));
};
const polishContext = (run: { store: any; workspace: ResumeWorkspace }): any =>
  ({ workspaceStore: run.store, activeEdit: { artifactId: "a", base: run.workspace, summary: "继续排版" } });

for (const [name, material] of Object.entries({ LITTLE, SOME, MUCH })) {
  test(`${name}: every fact is written, then the run ends without a question`, async () => {
    const run = await runScriptedGeneration(material);
    assert.deepEqual(run.steps, ["create", "group_work_units", "write_item_lines"]);
    assert.equal(run.calls, 3);
    assert.equal(run.questions, 0);
    assert.ok(isDeliverable(run.workspace));
    assert.deepEqual(unwritten(run.workspace), []);
    assert.equal(run.workspace.compileResult.pageCount, 1);
  });
}

test("the run goes on after the resume when the message asks for something more", () => {
  const written = { toolResults: [{ details: { draftFinished: true } }] } as any;
  const store = { latest: () => ({}) } as any;
  const ends = (text: string) => createResumeInteractionStop(store, () => text)(written);
  assert.equal(ends("为数据分析师这个岗位生成一份简历"), true);
  assert.equal(ends("为这个岗位生成一份简历，然后帮我准备面试问题"), false);
  assert.equal(ends("你觉得我适合这个岗位吗？"), false);
});

test("a graduate with three facts gets a page that can be used", async () => {
  const { workspace, texts } = await runScriptedGeneration(LITTLE);
  assert.equal(texts.length, 3);
  assert.ok(isDeliverable(workspace));
  assert.ok(workspace.compileResult.usageRatio < 0.5);
});

test("继续排版 runs only when it is asked for, and leaves a better page", async () => {
  const run = await runScriptedGeneration(MUCH);
  assert.equal(resumeAgentNextAction(run.workspace).mode, "stop");
  const context = polishContext(run);
  assert.equal(beginLayoutPolish(context), true);
  assert.notEqual(resumeAgentNextAction(run.store.latest()!).mode, "stop");
  const steps = await run.say("继续排版");
  endLayoutPolish(context);
  const after = run.store.latest()!;
  assert.ok(steps.length > 0 && steps.length <= 20, String(steps));
  assert.ok(isBetterPage(after, run.workspace));
  assert.ok(isDeliverable(after));
  assert.equal(after.layoutPolish, undefined);
  assert.equal(resumeAgentNextAction(after).mode, "stop", "nothing goes on by itself afterwards");
});

test("a page that cannot be improved stays exactly as it was", async () => {
  const run = await runScriptedGeneration(LITTLE);
  const context = polishContext(run);
  beginLayoutPolish(context);
  const steps = await run.say("继续排版");
  assert.ok(steps.length <= 12, String(steps));
  assert.ok(!steps.includes("request_more_material"), "polish never asks for material");
  endLayoutPolish(context);
  assert.deepEqual(run.store.latest(), run.workspace);
});

test("stopping in the middle keeps a usable version, never a worse one", async () => {
  const run = await runScriptedGeneration(MUCH);
  const context = polishContext(run);
  beginLayoutPolish(context);
  const polished = run.store.latest()!;
  const first = polished.structure.sections.flatMap(({ items }) => items).find(({ bullets }) => bullets.length)!;
  const broken = structuredClone(polished);
  broken.structure.sections.flatMap(({ items }) => items).find(({ id }) => id === first.id)!.bullets = [];
  broken.revision += 1;
  run.store.restore(broken);
  assert.equal(versionToPublish(context), undefined, "a half-written step does not reach the preview");
  endLayoutPolish(context);
  assert.deepEqual(run.store.latest(), run.workspace);
});
