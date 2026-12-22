import assert from "node:assert/strict";
import test from "node:test";

import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { evidenceForModel } from "../src/resume/workspace/agent-workspace-evidence.js";
import { resumeGenerationReadiness } from "../src/resume/workspace/generation-readiness.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createApplyResumeContentTool } from "../src/tools/agent-orchestrated/apply-content.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { createWorkspaceSnapshotBuilder, FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { completeFixtureWorkUnits, withFixtureWorkUnits } from "./support/resume-work-unit-fixture.js";

/** 93.5% of the page: above the 92% gate, below the 95% a first draft aims for. */
class QualifiedCompiler extends FixtureResumeCompiler {
  public override async compile(structure: Parameters<FixtureResumeCompiler["compile"]>[0]): Promise<ResumeCompileResult> {
    const result = await super.compile(structure);
    const written = result.bullets.length > 0;
    return { ...result, qualified: written, pageCount: 1, overflowPx: 0,
      usageRatio: written ? 0.935 : 0.2, usedHeightPx: written ? 935 : 200, availableHeightPx: 1000,
      violations: written ? [] : [{ code: "page_underfilled", message: "" }],
      bullets: result.bullets.map((bullet) => ({ ...bullet, lineCount: 8, lastLineRatio: 0.9 })) };
  }
}

// The model was told to fill the page further with no fact, no bullet and no line to do it with.
test("a qualified first draft with nothing left to add is told to stop", async () => {
  const store = new ResumeWorkspaceStore();
  const compiler = new QualifiedCompiler();
  await createResumeWorkspaceTool(createWorkspaceSnapshotBuilder(), compiler, store).execute("create", {
    generationStrategy: "general", language: "zh-CN", experiences: [{ experienceId: "work-1", tier: "main" }],
  } as never);
  completeFixtureWorkUnits(store);
  const workspace = store.latest()!;
  const result = await createApplyResumeContentTool(compiler, store).execute("write", {
    candidateId: workspace.candidateId, expectedRevision: workspace.revision,
    items: [{ itemId: "item-work-1", bullets: evidenceForModel(workspace.sourceSnapshot)
      .filter((entry) => entry.experienceId === "work-1").map((entry, index) =>
        withFixtureWorkUnits(workspace, {
          bulletId: `item-work-1-bullet-${index + 1}`, text: entry.text.replace(/。$/u, ""), plannedLines: 8,
          origin: "grounded" as const, evidenceIds: [entry.evidenceId],
        })) }],
  } as never);
  assert.equal(resumeGenerationReadiness(store.latest()!).ready, true);
  const { nextAction } = JSON.parse(String((result.content[0] as { text: string }).text));
  assert.deepEqual(nextAction, { mode: "stop" });
});
