/**
 * Legacy encodings accept each other's bytes, so "it decoded" proves nothing. Each national
 * character set puts the characters people really use into its first level, and text read with the
 * wrong one lands all over the table. The share of first-level characters tells them apart.
 */
type PairReader = (lead: number, trail: number) => "common" | "rare" | "invalid";

const gb18030: PairReader = (lead, trail) => {
  if (lead < 0x81 || lead > 0xfe || trail < 0x40 || trail === 0x7f || trail === 0xff) return "invalid";
  if (trail < 0xa1) return "rare";
  return (lead >= 0xb0 && lead <= 0xd7) || (lead >= 0xa1 && lead <= 0xa3) ? "common" : "rare";
};
const big5: PairReader = (lead, trail) => {
  if (lead < 0x81 || lead > 0xfe) return "invalid";
  if (!((trail >= 0x40 && trail <= 0x7e) || (trail >= 0xa1 && trail <= 0xfe))) return "invalid";
  return lead >= 0xa1 && lead <= 0xc6 ? "common" : "rare";
};
const shiftJis: PairReader = (lead, trail) => {
  if (!((lead >= 0x81 && lead <= 0x9f) || (lead >= 0xe0 && lead <= 0xfc))) return "invalid";
  if (trail < 0x40 || trail === 0x7f || trail > 0xfc) return "invalid";
  return lead <= 0x83 || (lead >= 0x88 && lead <= 0x97) ? "common" : "rare";
};
const PAIRS: Record<string, PairReader> = { gb18030, big5, shift_jis: shiftJis };

/** Traditional characters live outside GB2312's first level, so GBK text can score lower. */
const EXPECTED_SHARE = 0.8;
/** The system's own encoding keeps the text unless another one explains it clearly better. */
const SYSTEM_MARGIN = 0.15;

/** The encoding that explains the non-ASCII bytes best, or undefined when none stands out. */
export function likelyLegacyEncoding(
  content: Uint8Array,
  systemEncoding: string,
): string | undefined {
  if (looksLikeAccentedLatin(content)) return "windows-1252";
  let best: string | undefined;
  let bestShare = 0;
  for (const encoding of Object.keys(PAIRS)) {
    const share = commonShare(content, PAIRS[encoding]!) +
      (encoding === systemEncoding ? SYSTEM_MARGIN : 0);
    if (share > bestShare) { best = encoding; bestShare = share; }
  }
  return bestShare >= EXPECTED_SHARE ? best : undefined;
}

function commonShare(content: Uint8Array, read: PairReader): number {
  let common = 0;
  let total = 0;
  for (let index = 0; index < content.length; index += 1) {
    const lead = content[index]!;
    if (lead < 0x80) continue;
    total += 1;
    const trail = content[index + 1] ?? 0;
    // GB18030 four-byte characters (second byte 0-9) are valid but never everyday text.
    if (read === gb18030 && trail >= 0x30 && trail <= 0x39) { index += 3; continue; }
    const kind = read(lead, trail);
    if (kind === "invalid" && !(read === shiftJis && lead >= 0xa1 && lead <= 0xdf)) return 0;
    if (kind === "common") common += 1;
    if (kind !== "invalid") index += 1;
  }
  return total ? common / total : 0;
}

/** Accented letters and typographic marks stand alone between ASCII; CJK bytes come in pairs. */
function looksLikeAccentedLatin(content: Uint8Array): boolean {
  let alone = 0;
  let paired = 0;
  let besideLetter = 0;
  for (let index = 0; index < content.length; index += 1) {
    if (content[index]! < 0x80) continue;
    let end = index;
    while ((content[end + 1] ?? 0) >= 0x80) end += 1;
    if (end === index && isLatinTextByte(content[index]!)) {
      alone += 1;
      if (isAsciiLetter(content[index - 1]) || isAsciiLetter(content[index + 1])) besideLetter += 1;
    } else {
      paired += 1;
    }
    index = end;
  }
  return besideLetter > 0 && alone >= paired * 4 && besideLetter * 2 >= alone;
}

const LATIN_MARKS = new Set([
  0x80, 0x85, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x99, 0xa0, 0xa3, 0xa7, 0xa9, 0xab, 0xae, 0xb0, 0xb7, 0xbb,
]);

/** Accented letters and the marks found in Western prose; the rest are CJK lead bytes in practice. */
function isLatinTextByte(byte: number): boolean { return byte >= 0xc0 || LATIN_MARKS.has(byte); }

function isAsciiLetter(byte: number | undefined): boolean {
  return byte !== undefined && ((byte | 0x20) >= 0x61 && (byte | 0x20) <= 0x7a);
}
