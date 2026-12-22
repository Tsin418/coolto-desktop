import type { MatchReportEntry } from "../../match/report-store.js";
import { presentMatchResult } from "../../match/score-trust.js";
import type { MatchReportArtifactData } from "../shared/types.js";

/** What the match report card and panel show. */
export function matchReportArtifact(
  { report, jdTitle, jdCompany }: MatchReportEntry,
): MatchReportArtifactData {
  const presentation = presentMatchResult(report.finalScore, report.evidenceCompleteness);
  return {
    reportId: report.id,
    jdId: report.jd.jdId,
    jdTitle,
    jdCompany,
    finalScore: report.finalScore,
    tier: presentation.tier,
    dimensions: report.dimensions,
    highlights: report.highlights,
    gaps: report.gaps,
    coverageRatio: report.coverageRatio,
    evidenceCompleteness: report.evidenceCompleteness,
    scoreConfidence: presentation.confidence,
    displayScore: presentation.displayScore,
    modelId: report.meta.modelId,
    scorerVersion: report.meta.scorerVersion,
    generatedAt: report.meta.generatedAt,
    expired: report.expired,
    ...(report.expiredReason ? { expiredReason: report.expiredReason } : {}),
  };
}
