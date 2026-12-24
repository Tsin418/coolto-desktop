import type { MatchReportArtifactData } from "../../../shared/types.js";
import { localeCode, translate } from "../i18n/locale.js";

export function tierLabel(tier: MatchReportArtifactData["tier"]): string {
  if (tier === "excellent") return translate("优秀");
  if (tier === "good") return translate("良好");
  if (tier === "moderate") return translate("基本匹配");
  return translate("较弱");
}

export function tierColor(tier: MatchReportArtifactData["tier"]): string {
  if (tier === "excellent") return "var(--success)";
  if (tier === "good") return "var(--info)";
  if (tier === "moderate") return "var(--warning)";
  return "var(--danger)";
}

export function gapLabel(gap: { severity: string; duty?: boolean }): string {
  return gap.duty ? translate("岗位职责") : severityLabel(gap.severity);
}

function severityLabel(severity: string): string {
  if (severity === "must_have") return translate("必须");
  if (severity === "preferred") return translate("优先");
  return translate("可选");
}

export function displayScore(report: MatchReportArtifactData): number {
  return typeof report.displayScore === "number" ? report.displayScore : Math.round(report.finalScore);
}

/** Why the report must not be used any more, or "" while it is current. */
export function staleReasonText(report: MatchReportArtifactData): string {
  if (!report.expired) return "";
  if (report.expiredReason === "jd_deleted") return translate("岗位已删除，这份报告只供参考。");
  if (report.expiredReason === "jd_changed") return translate("岗位内容已修改，这份报告不再准确。");
  if (report.expiredReason === "experience_changed") return translate("用到的经历已修改，这份报告不再准确。");
  return translate("岗位或经历已修改，这份报告不再准确。");
}

export function canMatchAgain(report: MatchReportArtifactData): boolean {
  return report.expiredReason !== "jd_deleted";
}

export function reportTime(iso: string): string {
  return new Date(iso).toLocaleString(localeCode(), { dateStyle: "medium", timeStyle: "short" });
}
