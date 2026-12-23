import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { materialNumbers, missingNumbers, unsupportedNumbers } from "../src/experience/material-ingestion-inventory.js";
import { ExperienceMaterialIngestionStore } from "../src/experience/material-ingestion-store.js";
import type { ExperienceMaterialCommitInput, ExperienceMaterialCommitter } from "../src/experience/material-ingestion-types.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";

// A day written with dots, "2024.03.15", is a date. Text copied from the material unchanged holds no
// number the material lacks.

test("a text identical to the material holds no number the material lacks", () => {
  for (const source of [
    "项目于 2024.03.15 上线，覆盖 6 个城市",
    "2021.03.01-2023.06.30 青禾科技 运营经理",
    "2023.10.01—2023.10.07 国庆活动 GMV 1200 万",
  ]) {
    assert.deepEqual(missingNumbers(materialNumbers(source), source), [], `missing: ${source}`);
    assert.deepEqual(unsupportedNumbers(source, source), [], `unsupported: ${source}`);
  }
});

class MemoryCommitter implements ExperienceMaterialCommitter {
  public readonly inputs: ExperienceMaterialCommitInput[] = [];
  public async commit(input: ExperienceMaterialCommitInput) {
    this.inputs.push(input);
    return { experienceId: "experience-1", title: "t", created: false, duplicate: false, addedCharacters: 1,
      sectionCount: input.sections.length, numberCount: input.numberCount, criticalOutputCount: input.criticalOutputCount };
  }
}

test("a material with a day written with dots can be recorded in its own words", async () => {
  const source = "2021.03.01-2023.06.30 在青禾科技担任运营经理，搭建了 3 个看板。";
  const directory = await mkdtemp(join(tmpdir(), "coolto-dotted-days-"));
  try {
    const path = join(directory, "m.txt");
    await writeFile(path, source, "utf8");
    const files = new SelectedFileRegistry();
    const [selected] = await files.registerPaths([path]);
    const committer = new MemoryCommitter();
    const store = new ExperienceMaterialIngestionStore(files, committer);
    const { sessionId, chunk } = await store.begin({ kind: "file", fileId: selected!.id }, { kind: "existing", experienceId: "experience-1" });
    const record = (detailedText: string) => store.record({ sessionId, chunkId: chunk.chunkId, detailedText, coveredCriticalTexts: chunk.criticalTexts });
    // The other way out the tool names ("delete the listed numbers") is closed as well:
    const withoutDays = await record("2021.03-2023.06 在青禾科技担任运营经理，搭建了 3 个看板。");
    assert.equal(withoutDays.accepted, false, "dropping the days loses numbers of the material");
    const verbatim = await record(source);
    assert.equal(verbatim.accepted, true, JSON.stringify(verbatim));
    assert.equal(committer.inputs.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
