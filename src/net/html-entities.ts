/** HTML 4 names for U+00A1–U+00FF, in code point order. */
const LATIN1 = (
  "iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 " +
  "sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute " +
  "Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH " +
  "Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN " +
  "szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave " +
  "iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute " +
  "ucirc uuml yacute thorn yuml"
).split(" ");

const NAMED = new Map<string, string>([
  ["nbsp", " "], ["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", "\""], ["apos", "'"],
  ["ensp", " "], ["emsp", " "], ["thinsp", " "], ["zwnj", ""], ["zwj", ""], ["lrm", ""], ["rlm", ""],
  ["ndash", "–"], ["mdash", "—"], ["lsquo", "‘"], ["rsquo", "’"], ["sbquo", "‚"],
  ["ldquo", "“"], ["rdquo", "”"], ["bdquo", "„"], ["lsaquo", "‹"], ["rsaquo", "›"],
  ["bull", "•"], ["bullet", "•"], ["hellip", "…"], ["dagger", "†"], ["Dagger", "‡"],
  ["permil", "‰"], ["prime", "′"], ["Prime", "″"], ["euro", "€"], ["trade", "™"],
  ["larr", "←"], ["uarr", "↑"], ["rarr", "→"], ["darr", "↓"], ["harr", "↔"],
  ["minus", "−"], ["ne", "≠"], ["le", "≤"], ["ge", "≥"], ["asymp", "≈"], ["infin", "∞"],
  ["check", "✓"], ["star", "☆"], ["starf", "★"], ["OElig", "Œ"], ["oelig", "œ"],
  ["Scaron", "Š"], ["scaron", "š"], ["fnof", "ƒ"], ["circ", "ˆ"], ["tilde", "˜"],
  ...LATIN1.map((name, index) => [name, String.fromCodePoint(0xa1 + index)] as const),
]);

/**
 * Numeric references 128–159 mean Windows-1252 characters in HTML (`&#146;` is ’). The five
 * codes Windows-1252 leaves undefined stay the control character, as the standard says.
 */
const WINDOWS_1252_HIGH =
  "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

/** Single pass, so `&amp;lt;` stays the literal text `&lt;`. Unknown names are left as written. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{0,31});/gu,
    (whole, body: string) => {
      if (!body.startsWith("#")) {
        return NAMED.get(body) ?? NAMED.get(body.toLowerCase()) ?? whole;
      }
      const hex = body[1] === "x" || body[1] === "X";
      return codePointText(Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)) ?? whole;
    },
  );
}

function codePointText(value: number): string | undefined {
  if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) return undefined;
  if (value >= 0xd800 && value <= 0xdfff) return undefined;
  if (value >= 0x80 && value <= 0x9f) return WINDOWS_1252_HIGH[value - 0x80];
  return value === 0xa0 ? " " : String.fromCodePoint(value);
}
