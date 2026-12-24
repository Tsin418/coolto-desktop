import { isShortfallCode } from "../../../../resume/workspace/below-standard-delivery.js";
import { resumeShortfallReason } from "../../../../resume/workspace/blocked-reason.js";
import type { ResumeLibraryEntry } from "../../../shared/types.js";
import { joinWords, translate, translateFormat } from "../i18n/locale.js";

type SavedQuality = Pick<NonNullable<ResumeLibraryEntry["cloud"]>, "qualityStatus" | "qualityIssues">;

/** What a saved resume still lacks; undefined when it carries no such mark. */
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
    ? translateFormat("可以使用，还可以完善：{reasons}", { reasons: joinWords(reasons) })
    : translate("可以使用，还可以完善");
}
