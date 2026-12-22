import { hasPendingEvidenceAssessmentWork } from "./evidence-assessment.js";
import {
  allEvidenceWritten,
  assessmentCandidates,
  usedEvidenceIds,
} from "./evidence-assessment-candidates.js";
import type { ResumeWorkspace } from "./types.js";

/** Facts are still unused or unreviewed: the host refuses to end the writing here. */
export function automaticWritingUnfinished(workspace: ResumeWorkspace): boolean {
  return Boolean(workspace.workUnitMap) &&
    (workspace.workUnitMap!.status === "pending" ||
      (!workspace.evidenceAssessment && !allEvidenceWritten(workspace)) ||
      hasPendingEvidenceAssessmentWork(workspace));
}

/** What a model that repeats itself has to do differently. */
export function unfinishedWritingInstruction(
  workspace: ResumeWorkspace,
  mode: string,
): string[] {
  const used = usedEvidenceIds(workspace);
  const unused = assessmentCandidates(workspace)
    .filter((candidate) => !used.has(candidate.evidenceId));
  return [
    "同样的内容不要再提交一次，草稿不会因此变化。自动写作还没有做完，现在不能结束。",
    ...(mode === "write_item_lines" && unused.length ? [
      "第一项输出必须调用 apply_resume_content，用一次 items 提交该经历的完整要点：保留现有要点，并把下列还没写进草稿的事实写进去：",
      ...unused.slice(0, 12).map((candidate) => `${candidate.evidenceId}：${candidate.sourceQuote.slice(0, 60)}`),
    ] : [`第一项输出必须是完成最近回执中 nextAction.mode=${mode} 的一次工具调用。`]),
    `candidateId=${workspace.candidateId}`,
    `expectedRevision=${workspace.revision}`,
  ];
}
