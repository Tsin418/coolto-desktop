/**
 * Runs every clear step even when one fails (a locked file is common on Windows), then
 * reports like the other clear steps: a single failure as itself, so its `code` reaches
 * the clear result, and several as one AggregateError.
 */
export async function runAllClearSteps(
  steps: ReadonlyArray<() => Promise<unknown>>,
  message: string,
): Promise<void> {
  const failures: unknown[] = [];
  for (const step of steps) {
    try { await step(); } catch (error: unknown) { failures.push(error); }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, message);
}
