export const DERIVED_TITLE_LENGTH = 28;
export const RENAMED_TITLE_LENGTH = 80;

const visibleCharacters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * Cuts at a whole visible character. A UTF-16 slice can leave half an emoji
 * (shown as a replacement glyph) or turn a joined one into a different emoji.
 */
export function truncateTitle(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  let title = "";
  for (const { segment } of visibleCharacters.segment(value.slice(0, maxLength * 2))) {
    if (title.length + segment.length > maxLength) break;
    title += segment;
  }
  return title.trimEnd();
}

export function singleLineTitle(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}
