import type { ResumeCompileResult } from "../compiler-types.js";
import type { AgentItemContentInput } from "./agent-content-types.js";
import type { WorkspaceOperationReceipt } from "./agent-workspace-view.js";
import { rejectLostTailReflows } from "./tail-reflow-progress.js";
import type { TailRepairProgressState } from "./tail-repair-state.js";
import type { ResumeWorkspace } from "./types.js";

export function failedTailBulletIds(result: ResumeCompileResult): Set<string> {
  return new Set(result.bullets
    .filter((bullet) => !bullet.passed)
    .map((bullet) => bullet.bulletId));
}

/**
 * Tail rewrites reach the formal write as item updates. The tail processor
 * already recorded them as applied; any changed bullet of an item the write
 * rejected was lost and is recorded as a rejected reflow instead.
 */
export function tailProgressAfterWrite(input: {
  source: ResumeWorkspace;
  items: readonly AgentItemContentInput[];
  operation: Pick<WorkspaceOperationReceipt, "appliedItemIds" | "rejectedItems">;
  progress: TailRepairProgressState | undefined;
  failedBulletIds: ReadonlySet<string>;
}): TailRepairProgressState | undefined {
  if (!input.progress) return undefined;
  const applied = new Set(input.operation.appliedItemIds);
  const rejected = new Set(
    input.operation.rejectedItems.map((item) => item.itemId),
  );
  const currentText = new Map(input.source.structure.sections.flatMap(
    (section) => section.items.flatMap((item) =>
      item.bullets.map((bullet) => [bullet.id, bullet.text.trim()] as const)
    ),
  ));
  const lost = input.items.filter((item) => {
    const itemId = item.itemId.trim();
    return rejected.has(itemId) && !applied.has(itemId);
  }).flatMap((item) => item.bullets.flatMap((bullet) => {
    const bulletId = bullet.bulletId?.trim() ?? "";
    const text = bullet.text.trim();
    const before = currentText.get(bulletId);
    return before !== undefined && before !== text ? [{ bulletId, text }] : [];
  }));
  return rejectLostTailReflows(input.progress, lost, input.failedBulletIds);
}
