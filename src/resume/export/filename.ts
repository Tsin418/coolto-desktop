const CONTROL_OR_PATH = /[\u0000-\u001f\u007f/\\:*?"<>|]/gu;
const TRAILING_DOTS_OR_SPACES = /[. ]+$/u;
const LEADING_OR_TRAILING_SEPARATORS = /^[. -]+|[. -]+$/gu;
// macOS/APFS allows 255 UTF-8 bytes per name and a CJK character takes 3, so
// 120 characters can already be too long; leave room for ".pdf" and the
// writers' temporary suffixes.
const MAX_BASE_BYTES = 200;

/** "姓名-岗位.pdf", as recruiters ask for it; a title that already carries the name keeps it once. */
export function resumePdfFilename(title: string, personName?: string | null): string {
  const person = personName?.trim() ?? "";
  const cleaned = (person && !title.includes(person) ? `${person}-${title}` : title)
    .normalize("NFKC")
    .replace(CONTROL_OR_PATH, "-")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(TRAILING_DOTS_OR_SPACES, "")
    .replace(LEADING_OR_TRAILING_SEPARATORS, "");
  // Cut by code points: a UTF-16 slice can split an emoji into a lone surrogate (shown as �).
  const normalized = Array.from(cleaned).slice(0, 120).join("").trim();
  const withoutExtension = normalized
    .replace(/\.pdf$/iu, "")
    .replace(LEADING_OR_TRAILING_SEPARATORS, "");
  const base = withoutExtension.replace(/[-. ]/gu, "")
    ? withinUtf8Bytes(withoutExtension, MAX_BASE_BYTES)
    : "resume";
  return `${base}.pdf`;
}

function withinUtf8Bytes(value: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  if (encoder.encode(value).byteLength <= maxBytes) return value;
  let kept = "";
  let bytes = 0;
  for (const character of value) {
    bytes += encoder.encode(character).byteLength;
    if (bytes > maxBytes) break;
    kept += character;
  }
  return kept.replace(LEADING_OR_TRAILING_SEPARATORS, "") || "resume";
}
