import type { ResumeCompileResult } from "../compiler-types.js";
import type { ResumeShortfallCode } from "./below-standard-delivery.js";

/** A line for the user; `{name}` in it stands for a value. */
export interface UsableHint {
  text: string;
  values: Record<string, number>;
}

/** What a usable draft still lacks, as seen on the page. Measured values, no guess. */
export function usableHints(
  shortfalls: readonly ResumeShortfallCode[],
  compile: Pick<ResumeCompileResult, "usageRatio" | "violations">,
): UsableHint[] {
  const hints: UsableHint[] = [];
  const add = (text: string, values: UsableHint["values"] = {}): void => { hints.push({ text, values }); };
  const short = shortfalls.includes("bullet_tail_too_short")
    ? compile.violations.filter(({ code }) => code === "bullet_tail_too_short").length : 0;
  if (shortfalls.includes("page_underfilled")) {
    add("版面还空着约 {percent}%", { percent: Math.max(1, Math.round((1 - compile.usageRatio) * 100)) });
  } else if (shortfalls.includes("item_line_budget_shortfall") || shortfalls.includes("bullet_count_too_low")) {
    add("有的经历写得不多");
  }
  if (short === 1) add("有一条要点的最后一行偏短");
  if (short > 1) add("有 {count} 条要点的最后一行偏短", { count: short });
  if (shortfalls.includes("critical_skill_evidence_missing")) add("岗位要求的部分技能，经历里没有写到");
  return hints;
}

export function usableHintText(
  shortfalls: readonly ResumeShortfallCode[],
  compile: Pick<ResumeCompileResult, "usageRatio" | "violations">,
): string {
  return usableHints(shortfalls, compile).map(({ text, values }) =>
    text.replace(/\{(\w+)\}/gu, (_match, name: string) => String(values[name]))).join("；");
}

/** More rounds with the assistant can only help the layout, not what the experiences lack. */
export function canPolishLayout(shortfalls: readonly ResumeShortfallCode[] | undefined): boolean {
  return Boolean(shortfalls?.some((code) => code !== "critical_skill_evidence_missing"));
}
