import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// A PDF stores glyphs. When two characters share one, text read back from the PDF can be the wrong
// character: stock Noto Serif SC returns the radical U+2F64 for U+7528, so an applicant tracking system
// would not find the word. scripts/build-resume-fonts.py gives every character its own glyph.
const fonts = new URL(
  "../src/desktop/renderer/src/resume/template/fonts/", import.meta.url,
);
const fontPath = process.env.RESUME_FONT_UNDER_TEST;

test("every character of the Chinese resume font has its own glyph", async () => {
  const glyphs = characterGlyphs(await readFile(fontPath ?? new URL("NotoSerifSC-Regular.ttf", fonts)));
  assert.ok(glyphs.size > 27_000, `only ${glyphs.size} characters`);
  const owner = new Map<number, number>();
  const shared: string[] = [];
  for (const [character, glyph] of glyphs) {
    const other = owner.get(glyph);
    if (other === undefined) owner.set(glyph, character);
    else shared.push(`U+${other.toString(16)} and U+${character.toString(16)}`);
  }
  assert.deepEqual(shared.slice(0, 5), []);
  for (const character of "用高理户，。；") assert.ok(glyphs.get(character.codePointAt(0)!));
});

/** Reads the full-range character map (cmap format 12) of a TrueType font. */
function characterGlyphs(font: Buffer): Map<number, number> {
  const tables = font.readUInt16BE(4);
  let cmap = -1;
  for (let index = 0; index < tables; index += 1) {
    const record = 12 + index * 16;
    if (font.toString("latin1", record, record + 4) === "cmap") cmap = font.readUInt32BE(record + 8);
  }
  assert.ok(cmap > 0, "no cmap table");
  const glyphs = new Map<number, number>();
  for (let index = 0; index < font.readUInt16BE(cmap + 2); index += 1) {
    const subtable = cmap + font.readUInt32BE(cmap + 4 + index * 8 + 4);
    if (font.readUInt16BE(subtable) !== 12) continue;
    for (let group = 0; group < font.readUInt32BE(subtable + 12); group += 1) {
      const at = subtable + 16 + group * 12;
      const [first, last, glyph] = [0, 4, 8].map((offset) => font.readUInt32BE(at + offset)) as [number, number, number];
      for (let code = first; code <= last; code += 1) glyphs.set(code, glyph + code - first);
    }
  }
  return glyphs;
}
