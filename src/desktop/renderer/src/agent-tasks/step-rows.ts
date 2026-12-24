import type { AgentTaskActivityView } from "../../../shared/types.js";

export interface StepRow { step: AgentTaskActivityView; count: number }

/** A search rates every job it found: the same step many times in a row is one line, dated by the last. */
export function stepRows(steps: readonly AgentTaskActivityView[]): StepRow[] {
  const rows: StepRow[] = [];
  for (const step of steps) {
    const last = rows.at(-1);
    if (last && (["kind", "title", "detail", "status", "errorCode"] as const)
      .every((key) => last.step[key] === step[key])) last.count += 1;
    else rows.push({ step, count: 1 });
  }
  return rows;
}
