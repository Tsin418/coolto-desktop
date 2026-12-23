"""Build the Chinese resume fonts from the OFL-licensed Noto Serif SC variable font.

usage: python build-resume-fonts.py <NotoSerifSC-VF.ttf> <output.ttf> [weight]     (needs: pip install fonttools)
The weight is 400 (NotoSerifSC-Regular.ttf) unless given; NotoSerifSC-Bold.ttf is built with 700.

Noto Serif SC draws several characters with one glyph, for example U+7528 and the radical U+2F64.
A PDF stores glyphs, so text copied from the PDF (or read by an applicant tracking system) can come back
as the wrong character. Every character therefore gets its own copy of the glyph. Shapes and widths stay the same.
"""
import collections, copy, sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

def main(source, target, weight=400):
    font = instancer.instantiateVariableFont(TTFont(source), {"wght": int(weight)}, updateFontNames=True)
    cmap, groups = font.getBestCmap(), collections.defaultdict(list)
    for code, glyph in cmap.items(): groups[glyph].append(code)
    order, glyf = list(font.getGlyphOrder()), font["glyf"]
    # The plain character keeps the original glyph; compatibility forms and radicals get the copies.
    rank = lambda c: (0x2E80 <= c <= 0x2FDF or 0xF900 <= c <= 0xFAFF or c in (0xA0, 0xAD), c)
    moved = {}
    for glyph, codes in groups.items():
        for code in sorted(codes, key=rank)[1:]:
            name = f"{glyph}.u{code:04X}"; order.append(name); moved[code] = name
            glyf.glyphs[name] = copy.deepcopy(glyf[glyph]); font["hmtx"][name] = font["hmtx"][glyph]
            if "vmtx" in font: font["vmtx"][name] = font["vmtx"][glyph]
    font.setGlyphOrder(order); glyf.glyphOrder = order
    for table in font["cmap"].tables:
        if table.isUnicode() and hasattr(table, "cmap") and table.format != 14:
            table.cmap.update({c: n for c, n in moved.items() if c in table.cmap})
    # No kerning, punctuation squeezing or ligatures: one character, one glyph, one fixed width, so the
    # measured line breaks and the text read back from the PDF stay exact.
    for tag in ("GPOS", "GSUB", "GDEF", "BASE"):
        if tag in font: del font[tag]
    font["maxp"].numGlyphs = len(order); font["head"].modified = font["head"].created
    font.recalcTimestamp = False; font.save(target)
    check = collections.Counter(TTFont(target).getBestCmap().values())
    assert max(check.values()) == 1, "a glyph is still shared"
    print(f"{len(moved)} characters got their own glyph, {len(order)} glyphs in total")

main(*sys.argv[1:4])
