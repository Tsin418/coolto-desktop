import {
  RESUME_LAYOUT_TOLERANCE_PX,
  type ResumeCompileResult,
} from "../compiler-types.js";
import { missingResumeContactFields } from "../contracts/profile-contact.js";
import type { ResumeQualityIssue } from "../types.js";
import { resumeShortfallReason } from "./blocked-reason.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import type { ResumeWorkspace } from "./types.js";

/**
 * Shortfalls that still leave one complete, correct page. Facts, overflow, extra pages, fonts,
 * contact data and anything awaiting a decision are deliberately absent: nobody can confirm
 * those away.
 */
export const RESUME_SHORTFALL_CODES = [
  "page_underfilled",
  "item_line_budget_shortfall",
  "bullet_count_too_low",
  "bullet_tail_too_short",
  // The page claims nothing it cannot prove; it only lacks something the job asks for.
  "critical_skill_evidence_missing",
] as const;
export type ResumeShortfallCode = (typeof RESUME_SHORTFALL_CODES)[number];

const LAYOUT_SHORTFALLS: ReadonlySet<string> = new Set<ResumeShortfallCode>([
  "page_underfilled", "bullet_tail_too_short",
]);

/**
 * What a draft falls short of when it may be delivered as "below standard" after the user
 * confirmed exactly these points. Undefined when it is qualified, or when it may not be
 * delivered at all. It never changes the gates in resumeGenerationReadiness.
 */
export function belowStandardShortfalls(
  workspace: ResumeWorkspace,
): ResumeShortfallCode[] | undefined {
  const { ready, blockers } = resumeGenerationReadiness(workspace);
  if (ready || !completePage(workspace)) return undefined;
  const codes = new Set<string>();
  for (const blocker of blockers) {
    if (blocker.code === "layout_not_qualified") continue;
    if (!isShortfallCode(blocker.code)) return undefined;
    if (blocker.itemId && !hasBullets(workspace, blocker.itemId)) return undefined;
    codes.add(blocker.code);
  }
  const { compileResult } = workspace;
  if (!compileResult.qualified && !compileResult.violations.length) return undefined;
  for (const { code } of compileResult.violations) {
    if (!LAYOUT_SHORTFALLS.has(code)) return undefined;
    codes.add(code);
  }
  return codes.size ? RESUME_SHORTFALL_CODES.filter((code) => codes.has(code)) : undefined;
}

/** For status texts: an old draft that cannot be judged is simply not usable this way. */
export function usableBelowStandard(workspace: ResumeWorkspace): boolean {
  try {
    return Boolean(belowStandardShortfalls(workspace));
  } catch {
    return false;
  }
}

/** The plain-word reasons kept on the saved resume. */
export function shortfallQualityIssues(
  shortfalls: readonly ResumeShortfallCode[],
): ResumeQualityIssue[] {
  return shortfalls.map((code) => ({ code, message: resumeShortfallReason(code) }));
}

export function shortfallReasonText(shortfalls: readonly ResumeShortfallCode[]): string {
  return [...new Set(shortfalls.map(resumeShortfallReason))].join("、");
}

/** The user confirmed these exact shortfalls; anything else needs a new look and a new yes. */
export function assertShortfallsConfirmed(
  shortfalls: readonly ResumeShortfallCode[] | undefined,
  confirmed: readonly string[] | undefined,
): void {
  if (!shortfalls && !confirmed) return;
  if (shortfalls && confirmed && sameShortfalls(shortfalls, confirmed)) return;
  throw new Error("这份简历未达标，保存或导出前需要你确认当前的未达标原因。请重新打开预览后再试。");
}

export function sameShortfalls(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined,
): boolean {
  return (left ?? []).join(",") === (right ?? []).join(",");
}

/** Layout failures of one measurement that a confirmed delivery may still carry. */
export function isConfirmedLayoutShortfall(
  code: string,
  shortfalls: readonly ResumeShortfallCode[] | undefined,
): boolean {
  return LAYOUT_SHORTFALLS.has(code) &&
    Boolean(shortfalls?.includes(code as ResumeShortfallCode));
}

/** An unqualified measurement whose every failure was confirmed. */
export function isConfirmedBelowStandardLayout(
  result: ResumeCompileResult,
  shortfalls: readonly ResumeShortfallCode[] | undefined,
): boolean {
  return result.violations.length > 0 &&
    result.violations.every(({ code }) => isConfirmedLayoutShortfall(code, shortfalls));
}

export function parseShortfallCodes(value: unknown): ResumeShortfallCode[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length ||
    !value.every(isShortfallCode)) {
    throw new Error("简历未达标原因参数无效");
  }
  return [...value];
}

export function isShortfallCode(value: unknown): value is ResumeShortfallCode {
  return (RESUME_SHORTFALL_CODES as readonly unknown[]).includes(value);
}

function completePage(workspace: ResumeWorkspace): boolean {
  const { compileResult, structure } = workspace;
  return compileResult.pageCount === 1 &&
    compileResult.overflowPx <= RESUME_LAYOUT_TOLERANCE_PX &&
    compileResult.fontsReady &&
    compileResult.bullets.length > 0 &&
    hasResumeContact(structure.contact);
}

/** Name, phone and e-mail are there: without them no employer can answer. */
export function hasResumeContact(contact: ResumeWorkspace["structure"]["contact"]): boolean {
  if (!contact) return false;
  try {
    return !missingResumeContactFields({
      fullName: contact.name, phone: contact.phone, contactEmail: contact.email,
      location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null,
    }).length;
  } catch {
    return false;
  }
}

function hasBullets(workspace: ResumeWorkspace, itemId: string): boolean {
  return workspace.structure.sections.some((section) =>
    section.items.some((item) => item.id === itemId && item.bullets.length > 0));
}
