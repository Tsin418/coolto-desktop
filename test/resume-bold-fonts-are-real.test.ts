import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Without a bold font file Chromium thickens the regular one and writes the result into the PDF as
// Type 3 drawings with a wrong height. Text readers then mix neighbouring lines: "2021-09 – 2025-06"
// above "成都" came out as "2021-09 – 202成5-0都6", so an applicant tracking system lost dates and employers.
const root = new URL("../src/desktop/renderer/src/", import.meta.url);
const fonts = new URL("resume/template/fonts/", root);

test("every weight and family of the resume template has its own font file", async () => {
  const { templates } = JSON.parse(await readFile(
    new URL("resume/template/resume-layout-templates-v1.json", root), "utf8",
  )) as { templates: Array<{
    fonts: Record<string, { family: string }>;
    styles: Record<string, { font_weight?: number }>;
  }> };
  const css = await readFile(new URL("resume-renderer/fonts.css", root), "utf8").catch(() =>
    readFile(new URL("resume-renderer/style.css", root), "utf8"));
  const faces = [...css.matchAll(/@font-face \{([^}]+)\}/gu)].map(([, body]) => ({
    family: /font-family: "([^"]+)"/u.exec(body!)![1]!,
    weight: Number(/font-weight: (\d+)/u.exec(body!)![1]),
    range: /unicode-range: ([^;]+);/u.exec(body!)![1]!.replace(/\s+/gu, " "),
    file: /fonts\/([^"]+)"/u.exec(body!)![1]!,
  }));
  const weights = new Set(templates.flatMap(({ styles }) =>
    Object.values(styles).flatMap(({ font_weight: weight }) => weight ? [weight] : [])));
  assert.ok(weights.has(700));
  const families = new Set([
    ...templates.flatMap(({ fonts: used }) => Object.values(used).map(({ family }) => family)),
    "Liberation Serif Symbols",
  ]);
  for (const family of families) {
    const regular = faces.find((face) => face.family === family && face.weight === 400)!;
    for (const weight of weights) {
      const face = faces.find((item) => item.family === family && item.weight === weight);
      assert.ok(face, `${family} ${weight} has no font file`);
      assert.equal(face.range, regular.range, `${family} ${weight}`);
      assert.ok(existsSync(new URL(face.file, fonts)), face.file);
      if (weight !== regular.weight) assert.notEqual(face.file, regular.file);
    }
  }
});

test("the bold fonts cover the same characters as the regular ones, each with its own glyph", async () => {
  for (const family of ["NotoSerifSC", "LiberationSerif"]) {
    const [regular, bold] = await Promise.all(["Regular", "Bold"].map(async (weight) =>
      characterGlyphs(await readFile(new URL(`${family}-${weight}.ttf`, fonts)))));
    const missing = [...regular!.keys()].filter((code) => !bold!.has(code));
    assert.deepEqual(missing.slice(0, 5).map((code) => code.toString(16)), [], family);
    if (family === "NotoSerifSC") assert.equal(new Set(bold!.values()).size, bold!.size);
  }
});

test("the bold fonts are the reviewed files", async () => {
  for (const [file, checksum] of [
    ["NotoSerifSC-Bold.ttf", "21db937326564455772895072d95e433bd272307cd56fd6fa3d0de2b0c8f75f0"],
    ["LiberationSerif-Bold.ttf", "d754ba427cfe0bca54ae052384baa8f842da5bd6550ad4da024ac441e7a7d5ce"],
  ] as const) {
    assert.equal(createHash("sha256").update(await readFile(new URL(file, fonts))).digest("hex"), checksum, file);
  }
});

/** Reads the character maps (cmap formats 4 and 12) of a TrueType font. */
function characterGlyphs(font: Buffer): Map<number, number> {
  let cmap = 0;
  for (let index = 0; index < font.readUInt16BE(4); index += 1) {
    const record = 12 + index * 16;
    if (font.toString("latin1", record, record + 4) === "cmap") cmap = font.readUInt32BE(record + 8);
  }
  assert.ok(cmap > 0, "no cmap table");
  const glyphs = new Map<number, number>();
  for (let index = 0; index < font.readUInt16BE(cmap + 2); index += 1) {
    const table = cmap + font.readUInt32BE(cmap + 8 + index * 8);
    const format = font.readUInt16BE(table);
    if (format === 12) {
      for (let group = 0; group < font.readUInt32BE(table + 12); group += 1) {
        const at = table + 16 + group * 12;
        const [first, last, glyph] = [0, 4, 8].map((offset) => font.readUInt32BE(at + offset)) as [number, number, number];
        for (let code = first; code <= last; code += 1) glyphs.set(code, glyph + code - first);
      }
    } else if (format === 4) {
      const size = font.readUInt16BE(table + 6);
      for (let segment = 0; segment < size; segment += 2) {
        const last = font.readUInt16BE(table + 14 + segment);
        const first = font.readUInt16BE(table + 16 + size + segment);
        for (let code = first; code <= last && code < 0xffff; code += 1) {
          if (!glyphs.has(code)) glyphs.set(code, -code);
        }
      }
    }
  }
  return glyphs;
}
