import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { ExperienceMaterialIngestionStore } from "../src/experience/material-ingestion-store.js";
import { materialNumbers, missingNumbers } from "../src/experience/material-ingestion-inventory.js";
import type { ExperienceMaterialCommitInput, ExperienceMaterialCommitter } from "../src/experience/material-ingestion-types.js";

class MemoryCommitter implements ExperienceMaterialCommitter {
  public readonly inputs: ExperienceMaterialCommitInput[] = [];
  public async commit(input: ExperienceMaterialCommitInput) {
    this.inputs.push(input);
    return { experienceId: "experience-1", title: "t", created: false, duplicate: false, addedCharacters: 1,
      sectionCount: input.sections.length, numberCount: input.numberCount, criticalOutputCount: input.criticalOutputCount };
  }
}

// Coverage was a plain substring test, so "5%" counted as covered by "15%" and "3 个" by "13 个":
// the host committed a body whose numbers the model had changed.
test("a source number is not covered by a different number that contains it", () => {
  const source = materialNumbers("毛利率提升 5%，覆盖 3 个市场，交付 10 页报告，增长 2.5 倍。");
  assert.deepEqual(
    missingNumbers(source, "毛利率提升 15%，覆盖 13 个市场，交付 110 页报告，增长 12.5 倍。").sort(),
    [...source].sort(),
  );
  assert.deepEqual(missingNumbers(materialNumbers("提升 5%"), "提升 1.5%"), ["5%"]);
  assert.deepEqual(missingNumbers(materialNumbers("覆盖 3 个市场"), "覆盖十三个市场"), ["3 个"]);
  assert.deepEqual(missingNumbers(materialNumbers("增长 2 倍"), "增长 2.5 倍"), ["2 倍"]);
});

test("the same numbers still count as covered with spacing, width and punctuation changes", () => {
  const source = materialNumbers("毛利率提升 5%，覆盖 3 个市场，交付 10 页报告。");
  assert.deepEqual(missingNumbers(source, "毛利率提升5%；覆盖3个市场（亚太），交付１０页报告."), []);
  assert.deepEqual(missingNumbers(materialNumbers("提升 5%"), "5%"), []);
});

test("the host refuses a body whose numbers were changed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-material-number-boundary-"));
  try {
    const path = join(directory, "m.txt");
    const source = "毛利率提升 5%，覆盖 3 个市场。";
    await writeFile(path, source, "utf8");
    const files = new SelectedFileRegistry();
    const [selected] = await files.registerPaths([path]);
    const committer = new MemoryCommitter();
    const store = new ExperienceMaterialIngestionStore(files, committer);
    const started = await store.begin({ kind: "file", fileId: selected!.id }, { kind: "existing", experienceId: "experience-1" });
    const result = await store.record({
      sessionId: started.sessionId, chunkId: started.chunk.chunkId,
      detailedText: "毛利率提升 15%，覆盖 13 个市场。".padEnd(source.length, "补"),
      coveredCriticalTexts: started.chunk.criticalTexts,
    });
    assert.equal(result.accepted, false);
    assert.equal(committer.inputs.length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
