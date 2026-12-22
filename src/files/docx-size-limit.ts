import { inflateRawSync } from "node:zlib";

import { docxParts } from "./docx-parts.js";

/**
 * The text parts of a real document within the character limit unpack to far less. A 300 KB file
 * can hold 100 MB of them, and reading that takes more memory than this process may use.
 */
const MAX_TEXT_PARTS_BYTES = 8 * 1024 * 1024;

/** Unpacks the text parts within the limit, because the sizes a file states can be wrong. */
export function docxUnpacksTooLarge(content: Buffer): boolean {
  let left = MAX_TEXT_PARTS_BYTES;
  for (const { packed, deflated } of docxParts(content)) {
    const size = deflated ? inflatedSize(packed, left) : packed.length;
    if (size > left) return true;
    left -= size;
  }
  return false;
}

function inflatedSize(packed: Buffer, limit: number): number {
  try {
    return inflateRawSync(packed, { maxOutputLength: limit + 1 }).length;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") return limit + 1;
    throw error;
  }
}
