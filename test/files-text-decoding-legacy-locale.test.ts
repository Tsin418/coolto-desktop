import assert from "node:assert/strict";
import test from "node:test";

import { decodeTextBytes, legacyTextEncodings } from "../src/files/legacy-text-decoding.js";
import { parseSelectedMaterialDocument } from "../src/files/parse-selected-file.js";

// Notepad "ANSI" saves: Big5 on Traditional Chinese Windows (cp950), Shift-JIS on Japanese Windows (cp932).
const BIG5 = Buffer.from(
  "bc69befaa147b36ec5e9a475b57bae76a141bcf4b178b8eaaec6ae77bb50baf4b8f4b57ba6a1b35dad70a143", "hex",
);
const BIG5_TEXT = "履歷：軟體工程師，熟悉資料庫與網路程式設計。";
const SHIFT_JIS = Buffer.from("904596b18c6f97f08f918146835c83748367834583468341834783938357836a8341", "hex");
const SHIFT_JIS_TEXT = "職務経歴書：ソフトウェアエンジニア";
// "中文简历" in GB18030 / GBK (cp936, Simplified Chinese Windows).
const GBK = Buffer.from([0xd6, 0xd0, 0xce, 0xc4, 0xbc, 0xf2, 0xc0, 0xfa]);

test("Traditional Chinese locales decode Big5 text instead of GB18030 mojibake", () => {
  for (const locale of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-TW", "zh_TW", "ZH-hk"]) {
    assert.equal(decodeTextBytes(BIG5, locale), BIG5_TEXT, locale);
    assert.equal(legacyTextEncodings(locale)[0], "big5", locale);
  }
});

test("Japanese locales decode Shift-JIS text", () => {
  for (const locale of ["ja", "ja-JP", "ja_JP"]) {
    assert.equal(decodeTextBytes(SHIFT_JIS, locale), SHIFT_JIS_TEXT, locale);
    assert.equal(legacyTextEncodings(locale)[0], "shift_jis", locale);
  }
});

test("Simplified Chinese, English and unknown locales keep GB18030 first", () => {
  for (const locale of ["zh-CN", "zh-Hans-CN", "zh-SG", "zh", "en-US", "fr-FR", "", "und"]) {
    assert.deepEqual(legacyTextEncodings(locale), ["gb18030", "windows-1252"], locale);
    assert.equal(decodeTextBytes(GBK, locale), "中文简历", locale);
  }
});

test("UTF-8 and BOM-marked UTF-16 decode the same in every locale", () => {
  const utf8 = Buffer.from("履歷 résumé 职务経歴", "utf8");
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("職務経歴", "utf16le")]);
  for (const locale of ["zh-TW", "ja-JP", "zh-CN", "en-US"]) {
    assert.equal(decodeTextBytes(utf8, locale), "履歷 résumé 职务経歴", locale);
    assert.equal(decodeTextBytes(utf16, locale), "職務経歴", locale);
  }
});

test("the default locale comes from the system and .txt parsing uses it", async () => {
  const parsed = await parseSelectedMaterialDocument({
    metadata: { id: "f1", filename: "resume.txt", type: "text", sizeBytes: BIG5.byteLength },
    content: BIG5,
  });
  const systemLocale = Intl.DateTimeFormat().resolvedOptions().locale;
  assert.equal(parsed.text, decodeTextBytes(BIG5, systemLocale));
  assert.equal(decodeTextBytes(BIG5), decodeTextBytes(BIG5, systemLocale));
});
