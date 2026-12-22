import assert from "node:assert/strict";
import test from "node:test";

import { createResumeGenerationFollowUp, createResumeTurnGovernorRecovery } from
  "../src/desktop/main/resume-generation-follow-up.js";
import { createResumeInteractionStop } from "../src/desktop/main/resume-interaction-stop.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { evidenceForModel } from "../src/resume/workspace/agent-workspace-evidence.js";
import { resumeAgentNextAction } from "../src/resume/workspace/agent-next-action.js";
import { belowStandardShortfalls } from "../src/resume/workspace/below-standard-delivery.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createApplyResumeContentTool } from "../src/tools/agent-orchestrated/apply-content.js";
import { createAddResumeMaterialTool } from "../src/tools/agent-orchestrated/add-material.js";
import { createConfirmNoResumeMaterialTool } from "../src/tools/agent-orchestrated/confirm-no-material.js";
import { createDeclineResumeMaterialTool } from "../src/tools/agent-orchestrated/decline-material.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { completeFixtureWorkUnits, withFixtureWorkUnits } from "./support/resume-work-unit-fixture.js";

// Two short facts can never fill a page. Every fact was already in the draft, but the host kept
// asking for more lines, refused the stop it had itself ordered, and refused the user's
// "nothing more to add", so the run ended without a question and without a way forward.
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

async function thinDraft(strategy: "general" | "tailored" = "general") {
  const store = new ResumeWorkspaceStore();
  const compiler = new ThinCompiler();
  await createResumeWorkspaceTool(createWorkspaceSnapshotBuilder(), compiler, store).execute("create", {
    ...(strategy === "general" ? { generationStrategy: "general" } : { jdId: "jd-1" }),
    language: "zh-CN", experiences: [{ experienceId: "work-1", tier: "main" }],
  } as never);
  completeFixtureWorkUnits(store);
  const apply = createApplyResumeContentTool(compiler, store);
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

test("once every fact is written and the page stops growing, the user is asked for more", async () => {
  const { store, write } = await thinDraft();
  assert.equal((await write()).nextAction.mode, "write_item_lines", "the first draft may still be expanded");
  assert.equal((await write()).nextAction.mode, "write_item_lines", "one more attempt");
  const asked = await write();
  assert.equal(asked.nextAction.mode, "request_more_material");
  const action = resumeAgentNextAction(store.latest()!) as { question?: string };
  assert.match(action.question ?? "", /^【需要补充事实】.*补充/u);
});

test("while facts are still unused, the draft keeps being written", async () => {
  const { write } = await thinDraft();
  for (let round = 0; round < 4; round += 1) {
    assert.equal((await write(1)).nextAction.mode, "write_item_lines", `round ${round}`);
  }
});

test("a tailored draft still reaches the choice between the general resume and stopping", async () => {
  const { write } = await thinDraft("tailored");
  for (let round = 0; round < 4; round += 1) {
    assert.notEqual((await write()).nextAction.mode, "request_more_material", `round ${round}`);
  }
});

test("the stop that the run guard orders is accepted when nothing is left to assess", async () => {
  const { store, write } = await thinDraft("tailored");
  await write();
  const { candidateId, revision } = store.latest()!;
  assert.match(createResumeTurnGovernorRecovery(store)(1, "same_tool_sequence")!, /decline_resume_material/u);
  await createDeclineResumeMaterialTool(store, () => undefined).execute("guard", {
    candidateId, expectedRevision: revision, resolution: "best_effort_stalled",
  });
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "stop_insufficient_material");
  assert.deepEqual(belowStandardShortfalls(store.latest()!), ["page_underfilled", "item_line_budget_shortfall"]);
});

test("the run guard still cannot skip facts that were never considered", async () => {
  const { store, write } = await thinDraft("tailored");
  await write(1);
  const { candidateId, revision } = store.latest()!;
  await assert.rejects(createDeclineResumeMaterialTool(store, () => undefined).execute("guard", {
    candidateId, expectedRevision: revision, resolution: "best_effort_stalled",
  }), /不能提前结束/u);
});

test("the user may say there is nothing more before being asked", async () => {
  const { store, write, evidence } = await thinDraft();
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

// The closing pass ended, was reopened by the host's own rule, ended again, and so on until the
// limit of the whole run: more than twenty paid model calls without one new word.
test("one message without more material gets one closing pass, the next message another", async () => {
  const { store, write } = await thinDraft();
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
  for (let round = 0; round < 3; round += 1) await write();
  const fact = "带领 3 名实习生完成 2 次上线";
  await createAddResumeMaterialTool(store, () => 9, () => fact).execute("add", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    requestId: (resumeAgentNextAction(store.latest()!) as { requestId?: string }).requestId!,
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
  assert.notEqual(result.nextAction.mode, "integrate_supplemental_evidence");
});

// The model wrote one of two facts and repeated itself. The guard then ordered a stop that the
// host refuses while a fact is unused, so the run ended with an error instead of a fuller page.
test("a repeated write is told which facts are unused, not to stop where stopping is refused", async () => {
  const { store, write, evidence } = await thinDraft();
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
