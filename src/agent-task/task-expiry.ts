const DAY = 86_400_000;
export const MAX_VALID_DAYS = 90;

/** A task may run for this many days, counted from its first run when that is planned for later. */
export function taskExpiry(validDays: number, firstRun?: number, now = Date.now()): string {
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > MAX_VALID_DAYS) {
    throw new Error(`运行天数要在 1 到 ${MAX_VALID_DAYS} 天之间`);
  }
  return new Date(Math.max(now, firstRun ?? now) + validDays * DAY).toISOString();
}

/** The end given for a task, moved on when the task could not run even once before it. */
export function expiryAfterFirstRun(expiresAt: number, firstRun: number | undefined): number {
  return firstRun === undefined ? expiresAt : Math.max(expiresAt, firstRun + DAY);
}
