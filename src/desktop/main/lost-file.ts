import { readFile } from "node:fs/promises";

/** The ids whose file still holds something. One file at a time: there may be hundreds of long ones. */
export async function idsWithContent(
  ids: Iterable<string>, isLost: (id: string) => Promise<boolean>,
): Promise<Set<string>> {
  const kept = new Set<string>();
  for (const id of ids) if (!await isLost(id)) kept.add(id);
  return kept;
}

/**
 * Nothing of a stored file is left to read: it is empty, cut off or does not decrypt. Only then may
 * a backup replace it. One that is locked at this moment, or of a newer version, is not lost.
 */
export async function isLostFile(path: string, decode: (bytes: Buffer) => string): Promise<boolean> {
  const bytes = await readFile(path).catch(() => undefined);
  if (!bytes) return false;
  try { JSON.parse(decode(bytes)); return false; } catch { return true; }
}
