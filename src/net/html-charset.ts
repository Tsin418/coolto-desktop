/**
 * Decodes fetched HTML bytes with the page's declared charset instead of
 * assuming UTF-8, so GBK/GB18030/Big5 career sites do not turn into mojibake.
 * Precedence follows the HTML spec: BOM, then the Content-Type header, then a
 * `<meta>` declaration in the first 1024 bytes, then UTF-8.
 */
const META_PRESCAN_BYTES = 1024;
const META_CHARSET = /<meta\b[^>]*?charset\s*=\s*["']?\s*([A-Za-z0-9_:.-]+)/iu;

export function decodeHtmlBytes(bytes: Uint8Array, contentType: string | null): string {
  const label = bomCharset(bytes)
    ?? charsetParameter(contentType)
    ?? metaCharset(bytes)
    ?? "utf-8";
  return decodeWith(label, bytes);
}

export function charsetParameter(contentType: string | null): string | undefined {
  const match = contentType?.match(/;\s*charset\s*=\s*["']?([^"';\s]+)/iu);
  return match?.[1];
}

function bomCharset(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return "utf-8";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  return undefined;
}

function metaCharset(bytes: Uint8Array): string | undefined {
  const head = Buffer.from(bytes.subarray(0, META_PRESCAN_BYTES)).toString("latin1");
  const label = head.match(META_CHARSET)?.[1];
  // A byte-oriented prescan cannot have found a real UTF-16 declaration.
  return label && /^utf-?16/iu.test(label) ? "utf-8" : label;
}

/** Decodes with a declared charset label, falling back to UTF-8 for unknown labels. */
export function decodeWith(label: string | undefined, bytes: Uint8Array): string {
  try {
    return new TextDecoder((label ?? "utf-8").trim().toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}
