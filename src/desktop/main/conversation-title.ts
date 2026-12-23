/** Earlier versions cut a derived title at this many UTF-16 units, also inside a word. */
export const DERIVED_TITLE_LENGTH = 28;
export const RENAMED_TITLE_LENGTH = 80;
export const UNTITLED_CONVERSATION = "新对话";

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

/** A Chinese character is about as wide as two Latin letters and says as much as a short word. */
const DERIVED_TITLE_WIDTH = DERIVED_TITLE_LENGTH * 2;

/** The start of what the user wrote, cut at a whole word and about equally wide in any language. */
export function derivedTitle(value: string): string {
  let title = "";
  let width = 0;
  for (const { segment } of visibleCharacters.segment(value)) {
    width += segment.codePointAt(0)! < WIDE_CHARACTERS ? 1 : segment.length * 2;
    if (width > DERIVED_TITLE_WIDTH) {
      const word = /^(.+)\s\S*$/u.exec(title)?.[1];
      const insideWord = LATIN.test(segment) && LATIN.test(title.at(-1) ?? "");
      return `${(insideWord && word ? word : title).trimEnd()}…`;
    }
    title += segment;
  }
  return title;
}

const WIDE_CHARACTERS = 0x2e80;
const LATIN = /^[\p{Script=Latin}\p{N}'’-]$/u;

export function singleLineTitle(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}
