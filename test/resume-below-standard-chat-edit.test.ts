import assert from "node:assert/strict";
import test from "node:test";

import { canonicalizeResumeBoundaryResponse } from "../src/desktop/main/resume-boundary-response.js";
import { createResumeGenerationFollowUp } from "../src/desktop/main/resume-generation-follow-up.js";
import { userDraftEdit } from "../src/desktop/main/user-draft-edit.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { evidenceForModel } from "../src/resume/workspace/agent-workspace-evidence.js";
import { resumeAgentNextAction } from "../src/resume/workspace/agent-next-action.js";
import { belowStandardShortfalls } from "../src/resume/workspace/below-standard-delivery.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createApplyResumeContentTool } from "../src/tools/agent-orchestrated/apply-content.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { createGetResumeWorkspaceTool } from "../src/tools/agent-orchestrated/get-workspace.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { completeFixtureWorkUnits, withFixtureWorkUnits } from "./support/resume-work-unit-fixture.js";

// A thin draft always has an open question, and every write was refused while it was open. So the
// people with the least material could not change one word of their resume by chat.
class ThinCompiler extends FixtureResumeCompiler {
  public override async compile(structure: Parameters<FixtureResumeCompiler["compile"]>[0]): Promise<ResumeCompileResult> {
    const result = await super.compile(structure);
    return { ...result, qualified: false, pageCount: 1, overflowPx: 0, usageRatio: 0.2, usedHeightPx: 200,
      violations: [{ code: "page_underfilled", message: "" }],
      bullets: result.bullets.map((bullet) => ({ ...bullet, lineCount: 1 })) };
  }
}
const payload = (result: { content: readonly { type: string; text?: string }[] }) =>
  JSON.parse(String(result.content[0]?.text ?? "{}"));

async function askedDraft(message: { text: string; draftEdit?: "requested" | "applied" }) {
  const store = new ResumeWorkspaceStore();
  const compiler = new ThinCompiler();
  await createResumeWorkspaceTool(createWorkspaceSnapshotBuilder(), compiler, store).execute("create", {
    generationStrategy: "general", language: "zh-CN", experiences: [{ experienceId: "work-1", tier: "main" }],
  } as never);
  completeFixtureWorkUnits(store);
  const evidence = evidenceForModel(store.latest()!.sourceSnapshot).filter((entry) => entry.experienceId === "work-1");
  const write = createApplyResumeContentTool(compiler, store);
  for (let round = 0; round < 3; round += 1) {
    await write.execute("write", {
      candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
      items: [{ itemId: "item-work-1", bullets: evidence.map((entry, index) => withFixtureWorkUnits(store.latest()!, {
        bulletId: `item-work-1-bullet-${index + 1}`, text: entry.text.replace(/。$/u, ""), plannedLines: 2,
        origin: "grounded" as const, evidenceIds: [entry.evidenceId] })) }],
    } as never);
  }
  assert.equal(resumeAgentNextAction(store.latest()!).mode, "request_more_material");
  const current = { timestamp: Date.now() + 1000, ...message };
  const edit = createApplyResumeContentTool(compiler, store, undefined, userDraftEdit(current));
  const first = store.latest()!.structure.sections.flatMap((section) => section.items)
    .find((item) => item.id === "item-work-1")!.bullets[0]!;
  const change = async (text: string) => payload(await edit.execute("edit", {
    candidateId: store.latest()!.candidateId, expectedRevision: store.latest()!.revision,
    bulletUpdates: [{ bulletId: first.id, text }],
  } as never));
  return { store, change, first, current };
}
const answer = { role: "assistant", content: [{ type: "text", text: "已改好" }], timestamp: 1 } as never;

test("a complete below-standard draft can be edited by chat although a question is open", async () => {
  const { store, change, first, current } = await askedDraft({ text: "把第一条改短", draftEdit: "requested" });
  const shorter = first.text.slice(0, -2);
  const followUp = createResumeGenerationFollowUp(store, () => current.timestamp, () => current.text, () => current.draftEdit === "applied");
  assert.ok(followUp(1, answer), "before the change the message is still unanswered");
  const result = await change(shorter);
  assert.equal(result.operation.status, "success");
  assert.match(result.note, /不要继续改写其他内容/u);
  assert.equal(result.nextAction.mode, "request_more_material", "not an order to write more; the question stays open");
  assert.equal(current.draftEdit, "applied");
  assert.ok(JSON.stringify(store.latest()!.structure).includes(shorter));
  assert.deepEqual(belowStandardShortfalls(store.latest()!)?.includes("page_underfilled"), true, "the gates are as before");
  assert.equal(followUp(1, answer), undefined, "nothing more is ordered for this message");
  const messages = [{ role: "user", content: current.text, timestamp: 1 },
    { role: "toolResult", toolName: "apply_resume_content", isError: false, content: [], details: {}, timestamp: 2 }, answer] as never[];
  assert.equal(canonicalizeResumeBoundaryResponse(messages, store.latest(), 0, true), messages, "the old question is not repeated");
});

test("facts, new drafts and the end of the writing keep their rules", async () => {
  const invented = await askedDraft({ text: "把第一条改成获奖", draftEdit: "requested" });
  assert.equal((await invented.change("获得全国一等奖并管理 500 人团队")).operation.status, "rejected");
  assert.equal(invented.current.draftEdit, "requested");
  for (const message of [{ text: "生成一份简历" }, { text: "没有更多材料了", draftEdit: "requested" as const }]) {
    const { change, first } = await askedDraft(message);
    assert.match(JSON.stringify(await change(first.text.slice(0, -2))), /等待用户回应补充邀约/u);
  }
});

test("the assistant is told that it may change the text", async () => {
  const { store, current } = await askedDraft({ text: "把第一条改短", draftEdit: "requested" });
  const read = async (edit?: ReturnType<typeof userDraftEdit>) =>
    payload(await createGetResumeWorkspaceTool(store, () => 1, edit).execute("get", {})).recovery.instruction;
  assert.match(await read(userDraftEdit(current)), /bulletUpdates/u);
  assert.doesNotMatch(await read(), /bulletUpdates/u);
});
