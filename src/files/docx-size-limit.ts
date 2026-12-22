import { inflateRawSync } from "node:zlib";

/**
 * The text parts of a real document within the character limit unpack to far less. A 300 KB file
 * can hold 100 MB of them, and reading that takes more memory than this process may use.
 */
const MAX_TEXT_PARTS_BYTES = 8 * 1024 * 1024;
const DIRECTORY_ENTRY = Buffer.from("PK\u0001\u0002", "latin1");
const LOCAL_ENTRY = 0x04034b50;
const DEFLATED = 8;

/** Unpacks the text parts within the limit, because the sizes a file states can be wrong. */
export function docxUnpacksTooLarge(content: Buffer): boolean {
  let left = MAX_TEXT_PARTS_BYTES;
  for (let at = content.indexOf(DIRECTORY_ENTRY); at >= 0; at = content.indexOf(DIRECTORY_ENTRY, at + 1)) {
    if (at + 46 > content.length) break;
    const name = content.toString("latin1", at + 46, at + 46 + content.readUInt16LE(at + 28));
    if (!/\.(?:xml|rels)$/iu.test(name)) continue;
    const local = content.readUInt32LE(at + 42);
    if (local + 30 > content.length || content.readUInt32LE(local) !== LOCAL_ENTRY) {
      throw new Error("A part of the document is not where its directory says");
    }
    const start = local + 30 + content.readUInt16LE(local + 26) + content.readUInt16LE(local + 28);
    const packed = content.subarray(start, start + content.readUInt32LE(at + 20));
    const size = content.readUInt16LE(at + 10) === DEFLATED ? inflatedSize(packed, left) : packed.length;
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
