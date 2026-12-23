import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftEditingService } from "../src/desktop/main/resume-drafts/draft-editing-service.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import { getResumeFixture } from "../src/resume/fixtures.js";
import { compileWithFittingLayout, fitResumeLayout } from "../src/resume/layout-fit.js";
import { resumeLineSpacingPercent } from "../src/resume/layout-line-spacing.js";
import {
  defaultResumeLayoutTuning,
  isEnlargedResumeLayout,
  maximumResumeTextSizePercent,
  resumeTextSizePercent,
  withDefaultResumeLayout,
  withResumeLayout,
} from "../src/resume/layout-text-size.js";
import type { ResumeStructure } from "../src/resume/types.js";
import { resumeGenerationReadiness } from "../src/resume/workspace/generation-readiness.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

/** Measures like the renderer: the standard at the default layout, the pages as printed. */
class LayoutCompiler {
  calls = 0;
  constructor(private readonly base: ResumeCompileResult, public contentShare: number) {}
  async compile(structure: ResumeStructure): Promise<ResumeCompileResult> {
    this.calls += 1;
    const enlarged = isEnlargedResumeLayout(structure);
    const size = resumeTextSizePercent(structure) / 100;
    const printed = this.contentShare * size ** 2 * (resumeLineSpacingPercent(structure) / 100) *
      (1 + (structure.layout_tuning!.section_gap_scale - 1) * 0.05);
    const usageRatio = Math.min(this.contentShare, printed);
    const violations: ResumeCompileResult["violations"] = [];
    if (usageRatio < 0.92) violations.push({ code: "page_underfilled", message: "" });
    if (printed > 1) violations.push({ code: "page_overflow", message: "" });
    return { ...this.base, usageRatio, ...(enlarged ? { printedUsageRatio: printed } : {}),
      pageCount: printed > 1 ? 2 : 1, overflowPx: printed > 1 ? 40 : 0,
      qualified: violations.length === 0, violations };
  }
}
const layout = (structure: ResumeStructure) => ({
  size: resumeTextSizePercent(structure), spacing: resumeLineSpacingPercent(structure) });

test("text grows to 12 pt at most, and 100 % is the layout every resume starts with", () => {
  assert.equal(maximumResumeTextSizePercent("resume-standard"), 114);
  assert.equal(maximumResumeTextSizePercent("resume-sparse"), 106);
  const start = withDefaultResumeLayout(getResumeFixture("zh-qualified"));
  const large = withResumeLayout(start, { spacingPercent: 110, textSizePercent: 114 });
  assert.ok(large.layout_tuning!.body_font_scale * 9.75 <= 12);
  assert.deepEqual(layout(large), { size: 114, spacing: 110 });
  assert.throws(() => withResumeLayout(start, { spacingPercent: 100, textSizePercent: 115 }), /100%–114%/u);
  assert.deepEqual(withResumeLayout({ ...large, layout_tuning: { ...large.layout_tuning!, item_gap_scale: 3 } },
    { spacingPercent: 100, textSizePercent: 100 }).layout_tuning, defaultResumeLayoutTuning("resume-standard"));
});

test("fitting takes the largest layout that keeps one page, and tighter lines for too much text", async () => {
  const { ready } = await createReadySaveFixture();
  const short = await fitResumeLayout(new LayoutCompiler(ready.compileResult, 0.3), ready.structure);
  assert.deepEqual(layout(short!.structure), { size: 114, spacing: 125 });
  const medium = await fitResumeLayout(new LayoutCompiler(ready.compileResult, 0.75), ready.structure);
  assert.ok(medium!.compileResult.printedUsageRatio! > 0.9 && medium!.compileResult.printedUsageRatio! <= 0.98);
  assert.equal(medium!.compileResult.pageCount, 1);
  const long = await fitResumeLayout(new LayoutCompiler(ready.compileResult, 1.05), ready.structure);
  assert.ok(layout(long!.structure).spacing < 100);
  assert.equal(layout(long!.structure).size, 100);
  assert.equal(await fitResumeLayout(new LayoutCompiler(ready.compileResult, 1.3), ready.structure), undefined);
});

test("larger letters do not make a short resume ready", async () => {
  const { ready } = await createReadySaveFixture();
  const editor = new ResumeManualEditor(new LayoutCompiler(ready.compileResult, 0.8));
  for (const enlarged of [await editor.fitToPage(ready), await editor.setLineSpacing(ready, 110, 104)]) {
    assert.ok(enlarged.compileResult.printedUsageRatio! >= 0.92, "the page looks full");
    const { ready: isReady, blockers } = resumeGenerationReadiness(enlarged);
    assert.equal(isReady, false);
    assert.ok(blockers.some(({ code }) => code === "layout_not_qualified"));
    assert.notEqual(enlarged.status, "ready_for_approval");
    assert.deepEqual(enlarged.structure.sections, ready.structure.sections);
  }
});

test("new text by the assistant goes back to the default size instead of overflowing", async () => {
  const { ready } = await createReadySaveFixture();
  const large = withResumeLayout(ready.structure, { spacingPercent: 125, textSizePercent: 114 });
  const kept = structuredClone(large);
  assert.equal((await compileWithFittingLayout(new LayoutCompiler(ready.compileResult, 0.4), kept)).pageCount, 1);
  assert.deepEqual(layout(kept), { size: 114, spacing: 125 });
  const longer = structuredClone(large);
  const result = await compileWithFittingLayout(new LayoutCompiler(ready.compileResult, 0.94), longer);
  assert.equal(result.qualified, true);
  assert.deepEqual(layout(longer), { size: 100, spacing: 100 });
});

test("fitting is one local version: refused for an old revision, and can be undone", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-resume-fit-"));
  try {
    const { ready } = await createReadySaveFixture();
    const drafts = new ResumeDraftService("user-1", new ResumeDraftFileRepository("user-1", directory, {
      encode: (value) => new TextEncoder().encode(value), decode: (value) => new TextDecoder().decode(value) }));
    const editing = new ResumeDraftEditingService(
      drafts, new ResumeManualEditor(new LayoutCompiler(ready.compileResult, 0.5)));
    const { draft } = await drafts.syncWorkspace({ conversationId: "conversation-1", workspace: ready });
    const input = { artifactId: draft.artifactId, expectedRevision: ready.revision };
    const fitted = await editing.fitToPage(input);
    assert.equal(fitted.revision, ready.revision + 1);
    assert.equal(fitted.checkpoints.at(-1)?.label, "适应页面");
    assert.equal(layout(fitted.structure).size, 114);
    await assert.rejects(editing.fitToPage(input), /请重新调整版面/u);
    const again = await editing.fitToPage({ ...input, expectedRevision: fitted.revision });
    assert.equal(again.revision, fitted.revision, "nothing changed, no new version");
    const smaller = await editing.setLineSpacing({
      ...input, expectedRevision: fitted.revision, scalePercent: 125, textSizePercent: 108 });
    assert.equal(smaller.checkpoints.at(-1)?.label, "调整字号");
    const reset = await editing.setLineSpacing({
      ...input, expectedRevision: smaller.revision, scalePercent: 100, textSizePercent: 100 });
    assert.equal(reset.checkpoints.at(-1)?.label, "还原默认");
    const undone = await editing.restore({ artifactId: draft.artifactId, checkpointId: fitted.checkpoints[0]!.id });
    assert.deepEqual(undone.structure.layout_tuning, ready.structure.layout_tuning);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
