import {
  isShortfallCode,
  type ResumeShortfallCode,
} from "../../../../resume/workspace/below-standard-delivery.js";
import { resumeShortfallReason } from "../../../../resume/workspace/blocked-reason.js";
import type { ResumeLibraryEntry } from "../../../shared/types.js";
import { localeCode, translate, translateFormat } from "../i18n/locale.js";

type SavedQuality = Pick<NonNullable<ResumeLibraryEntry["cloud"]>, "qualityStatus" | "qualityIssues">;

/** Plain reasons for the shortfalls of a draft, one line each; two codes can share a reason. */
export function shortfallReasons(codes: readonly ResumeShortfallCode[]): string[] {
  return [...new Set(codes.map((code) => translate(resumeShortfallReason(code))))];
}

/** Why a saved resume is below standard; undefined when it carries no such mark. */
export function belowStandardReasons(
  saved: SavedQuality | null | undefined,
): string[] | undefined {
  if (saved?.qualityStatus !== "needs_revision" && saved?.qualityStatus !== "failed") {
    return undefined;
  }
  return [...new Set((saved.qualityIssues ?? []).map(({ code, message }) =>
    translate(isShortfallCode(code) ? resumeShortfallReason(code) : message)))];
}

export function belowStandardSummary(reasons: readonly string[]): string {
  return reasons.length
    ? translateFormat("未达标：{reasons}", { reasons: joinReasons(reasons) })
    : translate("未达标");
}

export function joinReasons(reasons: readonly string[]): string {
  return reasons.join(localeCode() === "zh-CN" ? "、" : ", ");
}
