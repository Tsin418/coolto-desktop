import assert from "node:assert/strict";
import test from "node:test";

import { createResumeInteractionStop } from "../src/desktop/main/resume-interaction-stop.js";
import { beginLayoutPolish, endLayoutPolish, isBetterPage, versionToPublish } from "../src/desktop/main/resume-polish-run.js";
import { usedEvidenceIds, assessmentCandidates } from "../src/resume/workspace/evidence-assessment-candidates.js";
import { resumeAgentNextAction } from "../src/resume/workspace/agent-next-action.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { isDeliverable } from "../src/resume/workspace/usable-delivery.js";
import { LITTLE, MUCH, SOME } from "./support/scripted-resume-materials.js";
import { LengthCompiler, runScriptedGeneration } from "./support/scripted-resume-run.js";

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

// The host offered open facts in the order of the experiences: with the most relevant one last, the
// page was full before half of its facts were on it.
test("when not everything fits, the facts of the most relevant experience are written first", async () => {
  const [other, less, main, more] = MUCH.work;
  const run = await runScriptedGeneration({ ...MUCH, firstBullets: 2,
    work: [less!, more!, { ...main!, facts: [...other!.facts, ...main!.facts], main: true }] }, new LengthCompiler(38));
  const open = unwritten(run.workspace);
  assert.ok(open.length > 0, "more facts than one page holds");
  assert.deepEqual(open.filter(({ experienceId }) => experienceId === "work-3"), []);
  assert.ok(isDeliverable(run.workspace));
  assert.equal(run.questions, 0);
  assert.ok(run.calls <= 8, String(run.steps));
});

test("a full page on which the main experience is too short takes one more of its facts", async () => {
  const { store, workspace } = await runScriptedGeneration({ ...MUCH, firstBullets: 2 });
  const main = workspace.structure.sections.flatMap(({ items }) => items).find(({ id }) => id === "item-work-1")!;
  const [kept, ...gone] = main.bullets;
  main.bullets = [kept!];
  workspace.bulletProvenance = workspace.bulletProvenance!.filter(({ bulletId }) => !gone.some(({ id }) => id === bulletId));
  workspace.compileResult = { ...workspace.compileResult, usedHeightPx: 935, usageRatio: 0.935,
    bullets: workspace.compileResult.bullets.filter(({ bulletId }) => !gone.some(({ id }) => id === bulletId)) };
  store.restore(workspace);
  const action: any = resumeAgentNextAction(workspace);
  assert.equal(action.mode, "increase_usage");
  assert.equal(action.maximumAddedBullets, 1);
  assert.ok(action.groundedAdditionTargets.every(({ itemId }: any) => itemId === "item-work-1"));
  workspace.compileResult.usedHeightPx = 975;
  assert.equal(resumeAgentNextAction(workspace).mode, "stop", "no room for another line pair");
});

test("a fuller page that lost a fact is not a better one", async () => {
  const { workspace } = await runScriptedGeneration(SOME);
  const revision = workspace.revision + 1;
  const fuller = { ...structuredClone(workspace), revision, compileObservedRevision: revision };
  fuller.compileResult.usageRatio += 0.2;
  assert.equal(isBetterPage(fuller, workspace), true);
  const item = fuller.structure.sections.flatMap(({ items }) => items).find(({ id }) => id === "item-work-2")!;
  const { id } = item.bullets.pop()!;
  fuller.bulletProvenance = fuller.bulletProvenance!.filter(({ bulletId }) => bulletId !== id);
  fuller.bindings = fuller.bindings.filter(({ bulletId }) => bulletId !== id);
  fuller.compileResult.bullets = fuller.compileResult.bullets.filter(({ bulletId }) => bulletId !== id);
  assert.ok(isDeliverable(fuller), "usable, but one fact shorter");
  assert.equal(isBetterPage(fuller, workspace), false);
});

test("the run goes on after the resume when the message asks for something more", () => {
  const written = { toolResults: [{ details: { draftFinished: true } }] } as any;
  const store = { latest: () => ({}) } as any;
  const ends = (text: string) => createResumeInteractionStop(store, () => text)(written);
  assert.equal(ends("为数据分析师这个岗位生成一份简历"), true);
  assert.equal(ends("为这个岗位生成一份简历，然后帮我准备面试问题"), false);
  assert.equal(ends("你觉得我适合这个岗位吗？"), false);
  for (const text of ["生成一份简历和一封求职信", "给这三个岗位各生成一份简历", "写一份中英文简历", "帮这个岗位准备简历，外加一段打招呼的话",
    "Write a resume and a cover letter", "Create two resumes, one for each job"]) assert.equal(ends(text), false, text);
  for (const text of ["生成一份通用简历", "用这段经历生成一份简历", "Create a general resume"]) assert.equal(ends(text), true, text);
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
