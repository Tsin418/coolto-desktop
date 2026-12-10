import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceCreateInput } from "../src/api/types.js";
import { ExperienceSyncStore } from
  "../src/desktop/main/experience-library/experience-sync-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type {
  EnqueueMutation,
  LocalEntity,
} from "../src/desktop/main/sync/local-sync-types.js";
import { normalizeImportCandidate } from "../src/import/validation.js";
import { importCandidateSchema } from
  "../src/tools/import-experiences/candidate-schema.js";

const INVALID: Array<{ label: string; input: Partial<ExperienceCreateInput>; error: RegExp }> = [
  { label: "impossible day", input: { startDate: "2026-02-30" }, error: /日期不是有效日历日期/u },
  { label: "impossible end day", input: { endDate: "2025-04-31" }, error: /日期不是有效日历日期/u },
  {
    label: "start after end",
    input: { startDate: "2026-05", endDate: "2025-01" },
    error: /结束日期不能早于开始日期/u,
  },
  { label: "201-char title", input: { title: "T".repeat(201) }, error: /经历标题必须为 1–200 个字符/u },
  { label: "81-char tag", input: { tags: ["x".repeat(81)] }, error: /经历标签必须为 1–80 个字符/u },
  {
    label: "201-char organization",
    input: { organization: "O".repeat(201) },
    error: /组织不能超过 200 个字符/u,
  },
];

function candidate(overrides: Partial<ExperienceCreateInput>): ExperienceCreateInput {
  return { category: "work", title: "Payments", content: "Shipped X", ...overrides };
}

class FakeLocalSyncStore {
  readonly entities = new Map<string, LocalEntity>();
  readonly writes: EnqueueMutation[] = [];

  resolveCreateIdentity(_type: string, key: string) {
    return { entityId: `exp-${key}`, operationId: `op-${key}` };
  }

  getEntity(_type: string, id: string): LocalEntity | undefined {
    return this.entities.get(id);
  }

  listEntities(): LocalEntity[] {
    return [...this.entities.values()];
  }

  enqueue(mutation: EnqueueMutation): string {
    this.writes.push(mutation);
    this.entities.set(mutation.entityId, {
      entityType: "experience", entityId: mutation.entityId, entityVersion: 0,
      localVersion: 1, syncStatus: "pending", operation: "upsert",
      changedAt: "2026-12-10T00:00:00Z", payload: mutation.localPayload!,
    });
    return mutation.operationId;
  }
}

function syncStore() {
  const local = new FakeLocalSyncStore();
  const store = new ExperienceSyncStore(
    local as unknown as LocalSyncStore, () => undefined, async () => undefined,
  );
  return { local, store };
}

test("import normalization rejects candidates the experience editor would reject", () => {
  for (const { label, input, error } of INVALID) {
    assert.throws(
      () => normalizeImportCandidate(candidate(input), "candidate-1"),
      error,
      label,
    );
  }
  const valid = normalizeImportCandidate(
    candidate({ startDate: "2024-02-29", endDate: "present", tags: ["y".repeat(80)] }),
    "candidate-1",
  );
  assert.equal(valid.startDate, "2024-02-29");
  assert.equal(valid.endDate, "present");
});

test("createExperience validates every create path before writing", async () => {
  const { local, store } = syncStore();
  for (const [index, { label, input, error }] of INVALID.entries()) {
    await assert.rejects(
      store.createExperience({ ...candidate(input), idempotencyKey: `bad-${index}` }),
      error,
      label,
    );
  }
  assert.equal(local.writes.length, 0);
  const created = await store.createExperience({
    ...candidate({ startDate: "2025-01-31", endDate: "2025-02", tags: ["TS"] }),
    idempotencyKey: "good",
  });
  assert.equal(created.startDate, "2025-01-31");
  assert.equal(local.writes.length, 1);
});

test("import candidate schema limits match the experience editor", () => {
  type JsonSchema = { maxLength?: number; items?: { maxLength?: number } };
  const properties = importCandidateSchema.properties as unknown as Record<string, JsonSchema>;
  assert.equal(properties.title?.maxLength, 200);
  assert.equal(properties.organization?.maxLength, 200);
  assert.equal(properties.role?.maxLength, 200);
  assert.equal(properties.location?.maxLength, 200);
  assert.equal(properties.tags?.items?.maxLength, 80);
});
