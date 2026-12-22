import assert from "node:assert/strict";
import test from "node:test";

import { decodeTextBytes } from "../src/files/legacy-text-decoding.js";

// Notepad "ANSI" saves, encoded by Windows itself with the named code page.
const SAMPLES = [
  ["cp950", "a6e6be50a5f8b9baa141ad74b364aac0b873b867c0e7a141aca1b0cac36ea5faa6a8aaf820333525a143", "行銷企劃，負責社群經營，活動曝光成長 35%。"],
  ["cp950", "a4fda470a9fa", "王小明"],
  ["cp950", "bc69befaa147b36ec5e9a475b57bae76a141bcf4b178b8eaaec6ae77bb50baf4b8f4b57ba6a1b35dad70a143", "履歷：軟體工程師，熟悉資料庫與網路程式設計。"],
  ["cp932", "89638bc68e788987835683588365838082cc8a4a94ad82f09253939682b581418f88979d8e9e8ad482f0333025925a8f6b82b582dc82b582bd8142", "営業支援システムの開発を担当し、処理時間を30%短縮しました。"],
  ["cp936", "b8bad4f0d4f6b3a4cfeec4bfa3acd7aabbafc2cacce1c9fd20333525a3acb8b2b8c7203132303020c3fbd3c3bba7a1a3", "负责增长项目，转化率提升 35%，覆盖 1200 名用户。"],
  ["cp932", "835c83748367834583468341", "ソフトウェア"],
  ["cp950", "a46aa470", "大小"],
  ["cp936", "d893d89f8ca3b0b8b9dcc0edc563d959c1cfb7d6cef6a3accaeccfa420507974686f6ea1a3", "負責專案管理與資料分析，熟悉 Python。"],
  ["cp1252", "52e973756de92097206e61ef766520636166e920696e205afc726963682c207365f16f7220656e67696e656572", "Résumé — naïve café in Zürich, señor engineer"],
  ["cp1252", "4a6f73e92047617263ed61", "José García"],
  ["cp1252", "4dfc6c6c65722c204772f6df6520fc6265722035204a616872652066fc72205175616c6974e47473736963686572756e67", "Müller, Größe über 5 Jahre für Qualitätssicherung"],
] as const;

test("an ANSI text file reads correctly whatever language the system displays", () => {
  for (const locale of ["zh-CN", "zh-TW", "ja-JP", "en-US", ""]) {
    for (const [codePage, hex, expected] of SAMPLES) {
      assert.equal(decodeTextBytes(Buffer.from(hex, "hex"), locale), expected, `${codePage} on ${locale || "unknown"}`);
    }
  }
});

test("bytes that read equally well both ways follow the system language", () => {
  const bytes = Buffer.from("bcf2c0fa", "hex");
  assert.equal(decodeTextBytes(bytes, "zh-CN"), "简历");
  assert.equal(decodeTextBytes(bytes, "en-US"), "简历");
  assert.notEqual(decodeTextBytes(bytes, "zh-TW"), "简历");
});

test("mostly English files with a few legacy characters still decode", () => {
  const gbk = Buffer.concat([Buffer.from("Resume of "), Buffer.from("bcf2c0fa", "hex"), Buffer.from(" - Python, SQL\r\n")]);
  assert.equal(decodeTextBytes(gbk, "en-US"), "Resume of 简历 - Python, SQL\r\n");
});
