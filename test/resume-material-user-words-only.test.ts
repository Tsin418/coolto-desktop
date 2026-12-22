import assert from "node:assert/strict";
import test from "node:test";

import type { ShouldStopAfterTurnContext } from "@earendil-works/pi-agent-core";

import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { canonicalizeResumeBoundaryResponse } from "../src/desktop/main/resume-boundary-response.js";
import { createResumeInteractionStop } from "../src/desktop/main/resume-interaction-stop.js";
import type { ExperienceWriteProposal } from "../src/experience/maintenance-types.js";
import { factsNotStatedByUser } from "../src/experience/user-stated-text.js";
import { RESUME_EXPERIENCE_SYNC_ACTION_TYPE } from "../src/resume/material/experience-sync-approval.js";
import { createResumeExperienceSyncExecutor } from "../src/resume/material/experience-sync-executor.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createAddResumeMaterialTool } from "../src/tools/agent-orchestrated/add-material.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { completeFixtureWorkUnits } from "./support/resume-work-unit-fixture.js";

const FACT = "带领 20 人团队，使季度营收提升 300%";

class Proposals {
  public readonly bodies: string[] = [];
  public readonly executed: string[] = [];
  public readonly discarded: string[] = [];
  public constructor(public content: string) {}
  public async prepareUpdate(experienceId: string, changes: { content?: string }): Promise<ExperienceWriteProposal> {
    this.bodies.push(changes.content ?? "");
    return {
      id: `proposal-${this.bodies.length}`, kind: "update", experienceId,
      expectedEntityVersion: 1, expectedLocalVersion: 1,
      current: { title: "数据产品实习", content: this.content }, next: { title: "数据产品实习", content: changes.content },
      errorCode: null, preparedAt: "2026-08-17T00:00:00Z",
    } as unknown as ExperienceWriteProposal;
  }
  public execute(id: string) { this.executed.push(id); return {}; }
  public discard(id: string) { this.discarded.push(id); }
}

async function harness(input: { userText?: string; timestamp?: number; content?: string }) {
  const store = new ResumeWorkspaceStore();
  await createResumeWorkspaceTool(createWorkspaceSnapshotBuilder(), new FixtureResumeCompiler(), store)
    .execute("create", { jdId: "jd-1", language: "zh-CN",
      experiences: [{ experienceId: "edu-1" }, { experienceId: "work-1", tier: "secondary" }] });
  completeFixtureWorkUnits(store);
  const source = store.latest()!.sourceSnapshot.experiences.find((item) => item.id === "work-1")!.content;
  const proposals = new Proposals(input.content ?? source);
  const executors = new ActionExecutorRegistry();
  executors.register(RESUME_EXPERIENCE_SYNC_ACTION_TYPE, createResumeExperienceSyncExecutor(proposals));
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const tool = createAddResumeMaterialTool(store, () => input.timestamp, () => input.userText,
    { proposals, approvals });
  const add = async (facts: string[], experienceId = "work-1") => {
    const workspace = store.latest()!;
    return tool.execute("add", { candidateId: workspace.candidateId,
      expectedRevision: workspace.revision, experienceId, facts });
  };
  return { store, source, proposals, approvals, add };
}

for (const [label, userText, timestamp] of [
  ["typed two turns ago", "没有更多了，继续吧", 99],
  ["resumed from an approval card answer", "同意，按这个方案来", 99],
  ["no user text for this turn", undefined, 99],
  ["no user message for this turn", undefined, undefined],
] as const) {
  test(`a fact the user did not type this turn waits for approval: ${label}`, async () => {
    const value = await harness({ ...(userText ? { userText } : {}), ...(timestamp ? { timestamp } : {}) });
    const before = structuredClone(value.store.latest()!);
    const result = await value.add([FACT]);

    // Nothing reached the resume evidence or the Experience yet.
    assert.deepEqual(value.store.latest(), before);
    assert.deepEqual(value.proposals.executed, []);
    const [card] = value.approvals.listPending();
    assert.ok(card);
    assert.equal(card.actionType, RESUME_EXPERIENCE_SYNC_ACTION_TYPE);
    assert.equal(card.preview.items?.[0]?.description, FACT);
    const details = result.details as { approvalRequestId: string; unverifiedFacts: string[]; candidateId: string };
    assert.equal(details.approvalRequestId, card.id);
    assert.deepEqual(details.unverifiedFacts, [FACT]);
    assert.equal(details.candidateId, before.candidateId);

    // The user decides: accepting writes the fact to the Experience, once.
    await value.approvals.resolve(card.id, { type: "accept" });
    assert.deepEqual(value.proposals.executed, ["proposal-1"]);
    assert.equal(value.proposals.bodies[0], `${value.source.trimEnd()}\n${FACT}`);
  });
}

test("rejecting the card writes nothing", async () => {
  const value = await harness({ userText: "继续", timestamp: 99 });
  await value.add([FACT]);
  await value.approvals.resolve(value.approvals.listPending()[0]!.id, { type: "reject" });
  assert.deepEqual(value.proposals.executed, []);
  assert.deepEqual(value.proposals.discarded, ["proposal-1"]);
  assert.deepEqual(value.store.latest()!.supplementalEvidence ?? [], []);
});

test("one unverified fact holds back the whole batch", async () => {
  const value = await harness({ userText: "我负责周报。", timestamp: 99 });
  const result = await value.add(["负责周报", FACT]);
  assert.deepEqual(value.store.latest()!.supplementalEvidence ?? [], []);
  assert.equal(value.approvals.listPending()[0]!.preview.items?.[0]?.description, `负责周报\n${FACT}`);
  assert.deepEqual((result.details as { unverifiedFacts: string[] }).unverifiedFacts, [FACT]);
});

test("the card is built on the current Experience body, not the workspace's older copy", async () => {
  const value = await harness({ userText: "继续", timestamp: 99, content: "原文\n\n【材料沉淀】更新后的正文" });
  await value.add([FACT]);
  assert.deepEqual(value.proposals.discarded, ["proposal-1"]);
  assert.equal(value.proposals.bodies.at(-1), `原文\n\n【材料沉淀】更新后的正文\n${FACT}`);
});

test("facts the user typed this turn are still added without a card", async () => {
  for (const userText of [
    `补充一下：${FACT}。`,
    "带领20人团队,使季度营收提升300％",
    "带领　２０　人团队，\r\n使季度营收\n提升 ３００％！",
  ]) {
    const value = await harness({ userText, timestamp: 99 });
    await value.add([FACT]);
    assert.equal(value.approvals.listPending().length, 0, userText);
    assert.deepEqual(value.store.latest()!.supplementalEvidence?.map((item) => item.text), [FACT]);
  }
});

test("harmless differences match; cut numbers, dropped denials and new wording do not", () => {
  const said = [
    "I led 20 people and cut cost by 3.5%.", "没有负责预算", "负责增长项目", "覆盖 120 个国家",
    "不仅搭建了看板，还写了 SOP", "提升 3 倍",
  ].join("\n");
  for (const fact of ["- led 20\npeople", "LED 20 PEOPLE and cut cost by 3.5%", "负责增长项目。",
    "没有负责预算", "搭建了看板，还写了SOP", "提升 3 倍"]) {
    assert.deepEqual(factsNotStatedByUser([fact], said), [], fact);
  }
  for (const fact of ["负责预算", "20 个国家", "cut cost by 3", "cut cost by 35%", "提升 3",
    "led 200 people", "负责增长项目并获奖", "。", ""]) {
    assert.deepEqual(factsNotStatedByUser([fact], said), [fact], fact);
  }
});

test("a pending card ends the run and is what the user is told about", async () => {
  const value = await harness({ userText: "继续", timestamp: 99 });
  const result = await value.add([FACT]);
  const toolResult = { role: "toolResult", toolName: "add_resume_material", toolCallId: "add",
    isError: false, timestamp: 2, ...result };
  const stop = createResumeInteractionStop(value.store, () => "继续");
  assert.equal(stop({ toolResults: [toolResult] } as unknown as ShouldStopAfterTurnContext), true);
  const messages = canonicalizeResumeBoundaryResponse([
    { role: "user", content: [{ type: "text", text: "继续" }], timestamp: 1 },
    toolResult,
    { role: "assistant", content: [{ type: "text", text: "已写入你的经历。" }], timestamp: 3 },
  ] as never, value.store.latest(), 0);
  const last = messages.at(-1) as { content: { text: string }[] };
  assert.match(last.content[0]!.text, /确认卡/u);
  assert.doesNotMatch(last.content[0]!.text, /已写入/u);
});

// Found in the running app: education is shown as it is stored, so a fact added to it could never
// be written, and the draft stayed blocked with "supplemental_evidence_not_integrated".
test("a fact for an education entry is refused before it blocks the draft", async () => {
  const fact = "获得校级一等奖学金";
  const value = await harness({ userText: fact, timestamp: 99 });
  const before = structuredClone(value.store.latest()!);
  await assert.rejects(value.add([fact], "edu-1"), /教育经历[\s\S]*经历库/u);
  assert.deepEqual(value.store.latest(), before);
});
