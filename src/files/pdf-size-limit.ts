import { constants, inflateRawSync } from "node:zlib";

/**
 * What the pages draw and write. A detailed drawing unpacks to a few MB; a 400 KB file can hold
 * 200 MB, and pdf.js reads it on the thread that also answers the window.
 */
const MAX_PAGE_CONTENT_BYTES = 32 * 1024 * 1024;
/** Longer than the dictionary in front of any stream. */
const MAX_DICTIONARY_BYTES = 4_096;
const ZLIB_HEADER_BYTES = 2;

/** Pictures and fonts are rightly large, and reading the text does not unpack the pictures. */
const PICTURE_OR_FONT = /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType)\b|\/Length1\b/u;

export function pdfUnpacksTooLarge(content: Buffer): boolean {
  let left = MAX_PAGE_CONTENT_BYTES;
  for (let end = content.indexOf("endstream"), from = 0; end >= 0;
    from = end + 9, end = content.indexOf("endstream", from)) {
    const keyword = content.indexOf("stream", from);
    if (keyword >= end) continue;
    const before = content.toString("latin1", Math.max(from, keyword - MAX_DICTIONARY_BYTES), keyword);
    const dictionary = before.slice(before.lastIndexOf(" obj") + 1);
    if (!/\/(?:FlateDecode|Fl)\b/u.test(dictionary) || PICTURE_OR_FONT.test(dictionary)) continue;
    const start = keyword + 6 + (content[keyword + 6] === 0x0d ? 2 : 1);
    const size = inflatedSize(content.subarray(start + ZLIB_HEADER_BYTES, end), left);
    if (size > left) return true;
    left -= size;
  }
  return false;
}

/** Without the checksum, which pdf.js does not look at either; damaged content is its to judge. */
function inflatedSize(packed: Buffer, limit: number): number {
  try {
    return inflateRawSync(packed, { maxOutputLength: limit + 1, finishFlush: constants.Z_SYNC_FLUSH }).length;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE" ? limit + 1 : 0;
  }
}
