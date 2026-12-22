// Windows Notepad "ANSI" .txt files use the system code page: GBK/GB18030 on
// Simplified Chinese, Big5 on Traditional Chinese and Shift-JIS on Japanese
// Windows. GB18030 accepts almost any byte sequence, so Big5 / Shift-JIS bytes
// tried as GB18030 first come out as plausible-looking mojibake. The bytes
// themselves usually settle it; the system locale decides when they do not.

import { likelyLegacyEncoding } from "./legacy-text-scoring.js";

const TRADITIONAL_CHINESE_REGIONS = new Set(["tw", "hk", "mo", "hant"]);

export function systemTextLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return "";
  }
}

/** Legacy (non-Unicode) encodings to try after UTF-8, most likely first. */
export function legacyTextEncodings(locale: string): string[] {
  const [language = "", ...subtags] = locale.toLowerCase().split(/[-_]/u);
  if (language === "zh" && subtags.some((tag) => TRADITIONAL_CHINESE_REGIONS.has(tag))) {
    return ["big5", "gb18030", "windows-1252"];
  }
  if (language === "ja") return ["shift_jis", "gb18030", "windows-1252"];
  return ["gb18030", "windows-1252"];
}

export function decodeTextBytes(
  content: Uint8Array,
  locale: string = systemTextLocale(),
): string {
  const bomEncoding = content[0] === 0xff && content[1] === 0xfe ? "utf-16le"
    : content[0] === 0xfe && content[1] === 0xff ? "utf-16be" : undefined;
  const system = legacyTextEncodings(locale);
  const encodings = bomEncoding ? [bomEncoding]
    : ["utf-8", ...[likelyLegacyEncoding(content, system[0]!) ?? []].flat(), ...system];
  for (const encoding of encodings) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(content);
    } catch {
      continue;
    }
  }
  throw new Error("无法识别文本文件编码");
}
