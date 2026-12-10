/**
 * Gmail sync position, stored by the controller as an opaque string.
 *
 * - `history` without a page token is written as the bare historyId, the
 *   format every earlier release stored, so those cursors keep working.
 * - `list` continues the first 30-day messages.list listing at `pageToken`;
 *   `historyId` was taken before the listing began and is where history.list
 *   starts once the listing is done.
 * - `history` with a page token resumes a history.list run that stopped at the
 *   per-poll page limit.
 */
export type GmailSyncCursor =
  | { phase: "list"; historyId: string; pageToken: string }
  | { phase: "history"; historyId: string; pageToken?: string };

const PREFIX = "gmail-sync:v1:";

export function formatGmailCursor(cursor: GmailSyncCursor): string {
  if (!cursor.pageToken) return cursor.historyId;
  return `${PREFIX}${JSON.stringify({
    phase: cursor.phase, historyId: cursor.historyId, pageToken: cursor.pageToken,
  })}`;
}

/** Returns null for a damaged cursor, which the adapter treats as a fresh first sync. */
export function parseGmailCursor(value: string): GmailSyncCursor | null {
  if (!value.startsWith(PREFIX)) return value ? { phase: "history", historyId: value } : null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value.slice(PREFIX.length));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const { phase, historyId, pageToken } = parsed as Record<string, unknown>;
  if (typeof historyId !== "string" || !historyId) return null;
  if (typeof pageToken !== "string" || !pageToken) return null;
  return phase === "list" || phase === "history" ? { phase, historyId, pageToken } : null;
}
