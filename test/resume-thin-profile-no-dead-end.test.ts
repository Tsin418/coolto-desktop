import assert from "node:assert/strict";
import test from "node:test";

import { createResumeGenerationFollowUp, createResumeTurnGovernorRecovery } from
  "../src/desktop/main/resume-generation-follow-up.js";
import { createResumeInteractionStop } from "../src/desktop/main/resume-interaction-stop.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { evidenceForModel } from "../src/resume/workspace/agent-workspace-evidence.js";
import { resumeAgentNextAction } from "../src/resume/workspace/agent-next-action.js";
import { belowStandardShortfalls } from "../src/resume/workspace/below-standard-delivery.js";
import { tailoredResumeFallbackDecision } from "../src/resume/strategy/tailored-fallback.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createApplyResumeContentTool } from "../src/tools/agent-orchestrated/apply-content.js";
import { createAddResumeMaterialTool } from "../src/tools/agent-orchestrated/add-material.js";
import { createConfirmNoResumeMaterialTool } from "../src/tools/agent-orchestrated/confirm-no-material.js";
import { createDeclineResumeMaterialTool } from "../src/tools/agent-orchestrated/decline-material.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { markFinishedDraft } from "../src/tools/agent-orchestrated/delivery-mark.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { completeFixtureWorkUnits, withFixtureWorkUnits } from "./support/resume-work-unit-fixture.js";

// Two short facts can never fill a page. That draft is usable all the same: it is handed over as
// soon as its facts are written, instead of asking for lines it cannot have or for more material.
class ThinCompiler extends FixtureResumeCompiler {
  public override async compile(structure: Parameters<FixtureResumeCompiler["compile"]>[0]): Promise<ResumeCompileResult> {
    const result = await super.compile(structure);
    const lines = result.bullets.length;
    return { ...result, qualified: false, pageCount: 1, overflowPx: 0, usageRatio: 0.15 + lines * 0.02,
      usedHeightPx: 150 + lines * 20, violations: [{ code: "page_underfilled", message: "" }],
      bullets: result.bullets.map((bullet) => ({ ...bullet, lineCount: 1 })) };
  }
}

const payload = (result: { content: readonly { type: string; text?: string }[] }) =>
  JSON.parse(String(result.content[0]?.text ?? "{}"));

/** `unusable`: without a phone number nobody can deliver the page, so the writing cannot rest. */
async function thinDraft(strategy: "general" | "tailored" = "general", unusable = false) {
  const store = new ResumeWorkspaceStore();
  const compiler = new ThinCompiler();
  await createResumeWorkspaceTool(createWorkspaceSnapshotBuilder(), compiler, store).execute("create", {
    ...(strategy === "general" ? { generationStrategy: "general" } : { jdId: "jd-1" }),
    language: "zh-CN", experiences: [{ experienceId: "work-1", tier: "main" }],
  } as never);
  completeFixtureWorkUnits(store);
  if (unusable) {
    const workspace = store.latest()!;
    workspace.structure.contact!.phone = "";
    store.restore(workspace);
  }
  const apply = markFinishedDraft(createApplyResumeContentTool(compiler, store), store);
  const evidence = evidenceForModel(store.latest()!.sourceSnapshot)
    .filter((entry) => entry.experienceId === "work-1");
  const write = async (count = evidence.length) => payload(await apply.execute("write", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    items: [{ itemId: "item-work-1", bullets: evidence.slice(0, count).map((entry, index) =>
      withFixtureWorkUnits(store.latest()!, {
        bulletId: `item-work-1-bullet-${index + 1}`, text: entry.text.replace(/。$/u, ""), plannedLines: 2,
        origin: "grounded" as const, evidenceIds: [entry.evidenceId],
      })) }],
  } as never));
  return { store, write, evidence, apply };
}

test("a thin draft with every fact on it is usable at once, without a question", async () => {
  const { store, write } = await thinDraft();
  const written = await write();
  assert.deepEqual(written.nextAction, { mode: "stop" });
  assert.equal(store.latest()!.materialRequest, undefined);
  assert.notEqual(store.latest()!.status, "needs_user_decision");
  assert.deepEqual(belowStandardShortfalls(store.latest()!), ["page_underfilled", "item_line_budget_shortfall"]);
});

test("a draft nobody can use asks once when the page stops growing, and never again", async () => {
  const { store, write } = await thinDraft("general", true);
  assert.equal((await write()).nextAction.mode, "write_item_lines", "the first draft may still be expanded");
  assert.equal((await write()).nextAction.mode, "write_item_lines", "one more attempt");
  assert.equal((await write()).nextAction.mode, "request_more_material");
  const action = resumeAgentNextAction(store.latest()!) as { question?: string };
  assert.match(action.question ?? "", /^【需要补充事实】.*补充/u);
  const { materialRequest: _answered, pageFillProgress: _rounds, ...answered } = store.latest()!;
  store.restore({ ...answered, status: "writing" });
  await write();
  await write();
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "stop_insufficient_material");
});

test("facts that are not on the page yet come before the end, for two refused rounds at most", async () => {
  const { store, write, evidence, apply } = await thinDraft();
  const first = await write(1);
  assert.equal(first.nextAction.mode, "increase_usage");
  assert.equal(first.nextAction.requiredInput, "bulletAdditions");
  assert.deepEqual(first.nextAction.groundedAdditionTargets.map((target: any) => target.evidenceId),
    evidence.slice(1).map((entry) => entry.evidenceId));
  const added = payload(await apply.execute("add", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    bulletAdditions: evidence.slice(1).map((entry) => withFixtureWorkUnits(store.latest()!, {
      itemId: "item-work-1", text: entry.text.replace(/。$/u, ""), origin: "grounded" as const,
      evidenceIds: [entry.evidenceId],
    })),
  } as never));
  assert.equal(added.operation.status, "success");
  assert.deepEqual(added.nextAction, { mode: "stop" });

  const stuck = await thinDraft();
  await stuck.write(1);
  await stuck.write(1);
  assert.equal(resumeAgentNextAction(stuck.store.latest()!).mode, "increase_usage");
  await stuck.write(1);
  assert.equal(resumeAgentNextAction(stuck.store.latest()!).mode, "stop");
});

test("the choice of the general resume is left for a tailored draft that cannot be used", async () => {
  const usable = await thinDraft("tailored");
  await usable.write();
  assert.equal(tailoredResumeFallbackDecision(usable.store.latest(), "same_tool_sequence"), undefined);
  assert.equal(createResumeTurnGovernorRecovery(usable.store)(1, "same_tool_sequence"), undefined);
  const { store, write } = await thinDraft("tailored", true);
  for (let round = 0; round < 4; round += 1) {
    assert.notEqual((await write()).nextAction.mode, "request_more_material", `round ${round}`);
  }
  assert.equal(tailoredResumeFallbackDecision(store.latest(), "same_tool_sequence")?.mode, "choose_resume_strategy");
});

test("the stop that the run guard orders is accepted when nothing is left to assess", async () => {
  const { store, write } = await thinDraft("tailored", true);
  await write();
  const { candidateId, revision } = store.latest()!;
  assert.match(createResumeTurnGovernorRecovery(store)(1, "same_tool_sequence")!, /decline_resume_material/u);
  await createDeclineResumeMaterialTool(store, () => undefined).execute("guard", {
    candidateId, expectedRevision: revision, resolution: "best_effort_stalled",
  });
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "stop_insufficient_material");
});

test("the run guard still cannot skip facts that were never considered", async () => {
  const { store, write } = await thinDraft("tailored", true);
  await write(1);
  const { candidateId, revision } = store.latest()!;
  await assert.rejects(createDeclineResumeMaterialTool(store, () => undefined).execute("guard", {
    candidateId, expectedRevision: revision, resolution: "best_effort_stalled",
  }), /不能提前结束/u);
});

test("the user may say there is nothing more before being asked", async () => {
  const { store, write, evidence } = await thinDraft("general", true);
  const confirm = () => createConfirmNoResumeMaterialTool(store, () => 7).execute("none", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
  });
  await write(1);
  await assert.rejects(confirm(), Error, "facts from the user's own library are still unused");
  await write(evidence.length);
  await confirm();
  const workspace = store.latest()!;
  assert.equal(workspace.factNeutralAuthorization?.confirmedMessageTimestamp, 7);
  assert.notEqual(resumeAgentNextAction(workspace).mode, "request_more_material");
});

test("a user with nothing to add keeps the usable draft, and no other look at the facts starts", async () => {
  const { store, write } = await thinDraft();
  await write();
  await createConfirmNoResumeMaterialTool(store, () => 7).execute("none", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
  });
  assert.equal(store.latest()!.evidenceAssessment, undefined);
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "stop");
});

// The closing pass ended, was reopened by the host's own rule, ended again, and so on until the
// limit of the whole run: more than twenty paid model calls without one new word.
test("one message without more material gets one closing pass, the next message another", async () => {
  const { store, write } = await thinDraft("general", true);
  await write();
  const text = "没有更多材料了，请按现有内容完成";
  const confirm = (timestamp: number) => createConfirmNoResumeMaterialTool(store, () => timestamp).execute("none", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
  });
  const followUp = (timestamp: number) => createResumeGenerationFollowUp(store, () => timestamp, () => text)(timestamp, {
    role: "assistant", content: [{ type: "text", text: "草稿尚未达标" }], timestamp } as never);
  const stops = (timestamp: number) => createResumeInteractionStop(store, () => text, () => timestamp)({
    toolResults: [], message: { role: "assistant", content: [] } } as never);
  await confirm(7);
  await write();
  await write();
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "stop_insufficient_material");
  const { revision } = store.latest()!;
  await assert.rejects(confirm(7), /已经收尾过一次/u);
  assert.equal(store.latest()!.revision, revision);
  assert.equal(followUp(7), undefined);
  assert.equal(stops(7), true);
  assert.equal(typeof followUp(8), "object", "the user may ask for it again");
  assert.equal(stops(8), false);
  await confirm(8);
  assert.equal(store.latest()!.status, "writing");
});

// Every line must name its complete work unit, but the step that asks for the new fact never
// said which unit that fact had been put in, so no answer could be accepted.
test("a fact added in the chat can be written with what the assistant is told", async () => {
  const { store, write, apply } = await thinDraft();
  await write();
  const fact = "带领 3 名实习生完成 2 次上线";
  await createAddResumeMaterialTool(store, () => 9, () => fact).execute("add", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    experienceId: "work-1", facts: [fact],
  });
  completeFixtureWorkUnits(store);
  const action = resumeAgentNextAction(store.latest()!) as any;
  assert.equal(action.mode, "integrate_supplemental_evidence");
  const [target] = action.itemTargets;
  const unit = target.availableWorkUnits.find((entry: any) =>
    entry.evidence.some((evidence: any) => evidence.evidenceId === target.supplementalEvidence[0].evidenceId));
  assert.deepEqual(unit.evidence.map((entry: any) => entry.text), [fact]);
  const result = payload(await apply.execute("integrate", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    items: [{ itemId: target.itemId, bullets: [
      ...target.currentBullets.map((bullet: any) => ({ ...bullet, plannedLines: 1 })),
      { text: fact, origin: "grounded", plannedLines: 1, evidenceIds: unit.evidence.map((entry: any) => entry.evidenceId),
        workUnitIds: [unit.workUnitId] },
    ] }],
  } as never));
  assert.equal(result.operation.status, "success");
  assert.deepEqual(result.nextAction, { mode: "stop" }, "no question whether there is even more");
});

// The model wrote one of two facts and repeated itself. The guard then ordered a stop that the
// host refuses while a fact is unused, so the run ended with an error instead of a fuller page.
test("a repeated write is told which facts are unused, not to stop where stopping is refused", async () => {
  const { store, write, evidence } = await thinDraft("general", true);
  assert.ok(evidence.length > 1);
  await write(1);
  const instruction = createResumeTurnGovernorRecovery(store)(1, "same_tool_sequence")!;
  assert.doesNotMatch(instruction, /必须调用 decline_resume_material/u);
  assert.match(instruction, /apply_resume_content/u);
  for (const unused of evidence.slice(1)) assert.ok(instruction.includes(unused.evidenceId));
  assert.ok(!instruction.includes(`${evidence[0]!.evidenceId}：`), "a fact in the draft is not listed");
  await write();
  await write();
  assert.match(createResumeTurnGovernorRecovery(store)(1, "same_tool_sequence")!, /decline_resume_material/u);
});
