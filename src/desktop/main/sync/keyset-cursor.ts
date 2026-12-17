/**
 * Keyset pagination over local lists sorted by `updatedAt` desc, then `id` desc.
 * The cursor is a sort key, not a row reference: the next page starts at the
 * first row sorting strictly after it, so editing, archiving or deleting the
 * previous page's last row never ends the listing early.
 */
export interface KeysetRow {
  updatedAt: string;
  id: string;
}

export function compareKeysetDesc(a: KeysetRow, b: KeysetRow): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function encodeKeysetCursor(row: KeysetRow): string {
  return Buffer.from(`${row.updatedAt}\u0000${row.id}`, "utf8").toString("base64url");
}

/** Index of the first row in `sorted` (sorted with `compareKeysetDesc`) after `cursor`. */
export function keysetCursorStart(
  cursor: string | undefined,
  sorted: readonly KeysetRow[],
): number {
  if (!cursor) return 0;
  const parts = Buffer.from(cursor, "base64url").toString("utf8").split("\u0000");
  const [updatedAt, id] = parts;
  if (parts.length !== 2 || !updatedAt || !id) return sorted.length;
  const anchor = { updatedAt, id };
  const index = sorted.findIndex((row) => compareKeysetDesc(row, anchor) > 0);
  return index < 0 ? sorted.length : index;
}
