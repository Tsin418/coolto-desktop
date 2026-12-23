import type { ResumeCompiler } from "../workspace/compiler-port.js";
import type { ResumeCompileResult } from "../compiler-types.js";
import { fitResumeLayout } from "../layout-fit.js";
import { printsOnOnePage, withResumeLayout } from "../layout-text-size.js";
import { withSourceProfile } from "../source-changes.js";
import { stableStringify } from "../stable-snapshot.js";
import { resumeContact } from "../workspace/candidate-skeleton.js";
import { ResumeWorkspaceError } from "../workspace/errors.js";
import { generationWorkspaceStatus } from "../workspace/generation-readiness.js";
import { mechanicalCompileHash } from "../workspace/revision-delivery-contract.js";
import type { ResumeWorkspace } from "../workspace/types.js";
import { editBulletByHand } from "./manual-bullet-edit.js";

export type ResumeManualEditTarget =
  | { type: "bullet"; bulletId: string }
  | { type: "raw_text"; itemId: string };

export class ResumeManualEditor {
  public constructor(private readonly compiler: ResumeCompiler) {}

  public async edit(
    source: ResumeWorkspace,
    target: ResumeManualEditTarget,
    rawText: string,
  ): Promise<ResumeWorkspace> {
    const text = rawText.trim();
    if (!text) throw new Error("简历内容不能为空");
    const edited =
      target.type === "bullet"
        ? editBulletByHand(source, target.bulletId, text)
        : editRawText(source, target.itemId, text);
    return this.compileEdit(
      source,
      clearQualityMetadata(edited.structure),
      edited.bindings,
    );
  }

  public async setLineSpacing(
    source: ResumeWorkspace,
    scalePercent: number,
    textSizePercent?: number,
  ): Promise<ResumeWorkspace> {
    const structure = clearQualityMetadata(withResumeLayout(source.structure, {
      spacingPercent: scalePercent, ...(textSizePercent === undefined ? {} : { textSizePercent }),
    }));
    return this.compileEdit(
      source,
      structure,
      structuredClone(source.bindings),
      true,
    );
  }

  /** Text size, line spacing and gaps that fill the page best; no word and no standard changes. */
  public async fitToPage(source: ResumeWorkspace): Promise<ResumeWorkspace> {
    const fitted = await fitResumeLayout(this.compiler, clearQualityMetadata(source.structure));
    if (!fitted) {
      throw new ResumeWorkspaceError(
        "layout_line_spacing_overflow",
        "内容太多，缩小行间距后仍超出一页。请先精简要点，或在聊天中让助手删减",
      );
    }
    if (stableStringify(fitted.structure.layout_tuning) === stableStringify(source.structure.layout_tuning)) return source;
    return this.compileEdit(
      source, fitted.structure, structuredClone(source.bindings), true, fitted.compileResult);
  }

  /** Takes over the contact data of the profile; without a visible difference no revision is made. */
  public async setProfile(
    source: ResumeWorkspace,
    profile: ResumeWorkspace["sourceSnapshot"]["profile"],
  ): Promise<ResumeWorkspace> {
    const sourceSnapshot = stableStringify(profile) === stableStringify(source.sourceSnapshot.profile)
      ? source.sourceSnapshot : withSourceProfile(source.sourceSnapshot, profile);
    const updated: ResumeWorkspace = {
      ...source, sourceSnapshot,
      ...(source.workUnitMap ? { workUnitMap: {
        ...source.workUnitMap, sourceFingerprint: sourceSnapshot.sourceFingerprint } } : {}),
    };
    const contact = resumeContact(profile);
    if (stableStringify(contact) === stableStringify(source.structure.contact)) return updated;
    return this.compileEdit(
      updated,
      { ...clearQualityMetadata(source.structure), contact },
      structuredClone(source.bindings),
    );
  }

  /** The same text measured by today's layout, or undefined when nothing about it changed. */
  public async remeasure(source: ResumeWorkspace): Promise<ResumeWorkspace | undefined> {
    const structure = clearQualityMetadata(source.structure);
    const measured = await this.compiler.compile(structure);
    if (mechanicalCompileHash(measured) === mechanicalCompileHash(source.compileResult)) return undefined;
    return this.compileEdit(source, structure, structuredClone(source.bindings), false, measured);
  }

  private async compileEdit(
    source: ResumeWorkspace,
    structure: ResumeWorkspace["structure"],
    bindings: ResumeWorkspace["bindings"],
    rejectPageOverflow = false,
    measured?: ResumeCompileResult,
  ): Promise<ResumeWorkspace> {
    const compileResult = measured ?? await this.compiler.compile(structure);
    if (rejectPageOverflow && !printsOnOnePage(compileResult)) {
      throw new ResumeWorkspaceError(
        "layout_line_spacing_overflow",
        "继续增大字号或行间距将超过一页，已保持原来的版面",
      );
    }
    const revision = source.revision + 1;
    const { qualityReport: _qualityReport, ...withoutQuality } = source;
    const updated: ResumeWorkspace = {
      ...withoutQuality,
      revision,
      patchCount: source.patchCount + 1,
      status: "writing",
      structure,
      bindings,
      compileResult,
      compileObservedRevision: revision,
      bestSnapshot: {
        revision,
        structure: structuredClone(structure),
        bindings: structuredClone(bindings),
        compileResult: structuredClone(compileResult),
      },
      qualityReviewStarted: false,
      repairRound: 0,
      repairHistory: [],
    };
    updated.status = generationWorkspaceStatus(updated);
    return updated;
  }
}

function editRawText(
  source: ResumeWorkspace,
  itemId: string,
  text: string,
) {
  const structure = structuredClone(source.structure);
  const section = structure.sections.find((candidate) =>
    candidate.items.some((item) => item.id === itemId),
  );
  const item = section?.items.find((candidate) => candidate.id === itemId);
  if (!section || !item) {
    throw new ResumeWorkspaceError(
      "item_not_found",
      `Item ${itemId} was not found.`,
    );
  }
  if (section.type === "education") {
    throw new Error("教育信息来自经历库，不能在单份简历中修改");
  }
  item.raw_text = text;
  return { structure, bindings: structuredClone(source.bindings) };
}

function clearQualityMetadata(
  source: ResumeWorkspace["structure"],
): ResumeWorkspace["structure"] {
  const structure = structuredClone(source);
  delete structure.quality_status;
  delete structure.quality_issues;
  delete structure.layout_usage_ratio;
  return structure;
}
