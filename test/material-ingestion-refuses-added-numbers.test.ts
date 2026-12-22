import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ExperienceMaterialIngestionStore } from "../src/experience/material-ingestion-store.js";
import type { ExperienceMaterialCommitInput, ExperienceMaterialCommitter } from "../src/experience/material-ingestion-types.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";

// An import is written without a confirmation card, and its text later proves resume claims. The
// host checked that no source number was lost, but not that the agent had added none.
class MemoryCommitter implements ExperienceMaterialCommitter {
  public readonly inputs: ExperienceMaterialCommitInput[] = [];
  public async commit(input: ExperienceMaterialCommitInput) {
    this.inputs.push(input);
    return { experienceId: "experience-1", title: "t", created: false, duplicate: false, addedCharacters: 1,
      sectionCount: input.sections.length, numberCount: input.numberCount, criticalOutputCount: input.criticalOutputCount };
  }
}

async function withSession(
  source: string,
  run: (record: (detailedText: string) => ReturnType<ExperienceMaterialIngestionStore["record"]>, committer: MemoryCommitter) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-material-added-numbers-"));
  try {
    const path = join(directory, "m.txt");
    await writeFile(path, source, "utf8");
    const files = new SelectedFileRegistry();
    const [selected] = await files.registerPaths([path]);
    const committer = new MemoryCommitter();
    const store = new ExperienceMaterialIngestionStore(files, committer);
    const { sessionId, chunk } = await store.begin(
      { kind: "file", fileId: selected!.id }, { kind: "existing", experienceId: "experience-1" },
    );
    await run((detailedText) => store.record({
      sessionId, chunkId: chunk.chunkId, detailedText, coveredCriticalTexts: chunk.criticalTexts,
    }), committer);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

const SOURCE = "毛利率提升 5%，覆盖 3 个市场。";

test("a number the material never contained is refused and named, then the fixed text is accepted", async () => {
  await withSession(SOURCE, async (record, committer) => {
    const refused = await record(`${SOURCE}节省成本 200 万元，服务十二家客户。`);
    assert.equal(refused.accepted, false);
    assert.deepEqual(!refused.accepted && refused.unsupportedNumbers, ["2000000", "12"]);
    assert.equal(committer.inputs.length, 0);
    assert.equal((await record(`${SOURCE}并沉淀了复盘结论。`)).accepted, true);
    assert.equal(committer.inputs.length, 1);
  });
});

test("an inflated copy next to the original number is refused", async () => {
  await withSession(SOURCE, async (record) => {
    const refused = await record(`${SOURCE}毛利率最终提升 15%。`);
    assert.deepEqual(!refused.accepted && refused.unsupportedNumbers, ["15"]);
  });
});

test("list numbering and date or number formatting are not new facts", async () => {
  const source = "2024.03 - 2024.09 负责增长项目，覆盖 12000 名用户，召开 3 次评审。";
  for (const detail of [
    `1. ${source}\n2. 时间为 2024年3月 至 2024年9月\n3、用户规模为 1.2 万名`,
    `${source}\n（1）覆盖 12,000 名用户\n（2）三次评审均有纪要`,
  ]) {
    await withSession(source, async (record) => {
      const result = await record(detail);
      assert.equal(result.accepted, true, JSON.stringify(result));
    });
  }
});
