import assert from "node:assert/strict";
import test from "node:test";

import type { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { ExperienceMaterialIngestionStore } from
  "../src/experience/material-ingestion-store.js";
import type {
  ExperienceMaterialCommitInput,
  ExperienceMaterialCommitResult,
  ExperienceMaterialCommitter,
  ExperienceMaterialTarget,
} from "../src/experience/material-ingestion-types.js";

const TEXT = "在 Acme 负责支付系统重构，交付 3 个服务，延迟降低 40%，覆盖 120 万用户。";

type NewTarget = Extract<ExperienceMaterialTarget, { kind: "new" }>;

function newTarget(overrides: Partial<NewTarget> = {}): NewTarget {
  return {
    kind: "new", category: "work", title: "Acme 支付", organization: null, role: null,
    location: null, startDate: "2026-02", endDate: null, tags: [], ...overrides,
  };
}

class FlakyCommitter implements ExperienceMaterialCommitter {
  readonly inputs: ExperienceMaterialCommitInput[] = [];
  failures = 1;

  async commit(input: ExperienceMaterialCommitInput): Promise<ExperienceMaterialCommitResult> {
    this.inputs.push(input);
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (this.failures-- > 0) throw new Error("经历正文已变化，请重新读取后再沉淀材料");
    return {
      experienceId: "exp-1", title: "Acme 支付", created: true, duplicate: false,
      addedCharacters: 10, sectionCount: input.sections.length,
      numberCount: input.numberCount, criticalOutputCount: input.criticalOutputCount,
    };
  }
}

function ingestion(committer: ExperienceMaterialCommitter) {
  return new ExperienceMaterialIngestionStore(
    {} as SelectedFileRegistry, committer, undefined, () => TEXT,
  );
}

test("begin rejects a new target the experience validator would reject", async () => {
  const committer = new FlakyCommitter();
  const store = ingestion(committer);
  const invalid: Array<[Partial<NewTarget>, RegExp]> = [
    [{ startDate: "2026-02-30" }, /日期不是有效日历日期/u],
    [{ startDate: "2026-05", endDate: "2025-01" }, /结束日期不能早于开始日期/u],
    [{ title: "T".repeat(201) }, /经历标题必须为 1–200 个字符/u],
    [{ tags: ["x".repeat(81)] }, /经历标签必须为 1–80 个字符/u],
  ];
  for (const [overrides, error] of invalid) {
    await assert.rejects(
      store.begin({ kind: "text", selectedTexts: [TEXT] }, newTarget(overrides)),
      error,
    );
  }
  const begun = await store.begin(
    { kind: "text", selectedTexts: [TEXT] },
    newTarget({ startDate: "2024-02-29", endDate: "present" }),
  );
  assert.equal(begun.chunk.total, 1);
  assert.equal(committer.inputs.length, 0);
});

test("a failed final commit keeps the session so the same chunk can be retried", async () => {
  const committer = new FlakyCommitter();
  const store = ingestion(committer);
  const begun = await store.begin({ kind: "text", selectedTexts: [TEXT] }, newTarget());
  const record = {
    sessionId: begun.sessionId,
    chunkId: begun.chunk.chunkId,
    detailedText: [TEXT, TEXT, ...begun.chunk.numbers, ...begun.chunk.criticalTexts].join(" "),
    coveredCriticalTexts: begun.chunk.criticalTexts,
  };
  await assert.rejects(store.record(record), /经历正文已变化/u);

  const [retried, concurrent] = await Promise.allSettled([
    store.record(record),
    store.record(record),
  ]);
  assert.equal(retried.status, "fulfilled");
  if (retried.status !== "fulfilled") return;
  assert.equal(retried.value.accepted, true);
  assert.ok(retried.value.accepted && retried.value.done);
  assert.equal(concurrent.status, "rejected");
  assert.equal(committer.inputs.length, 2);
  assert.equal(committer.inputs[1]?.sections[0]?.text, record.detailedText);
  await assert.rejects(store.record(record), /材料沉淀会话不存在或已结束/u);
});
