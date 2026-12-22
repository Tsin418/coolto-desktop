import assert from "node:assert/strict";
import test from "node:test";

import { createExperienceMaterialRelationCommitPort } from
  "../src/desktop/main/material/experience-material-relation-commit-port.js";
import { ExperienceMutationExecutor } from
  "../src/desktop/main/experience-library/experience-mutation-executor.js";
import { ExperienceProposalService } from
  "../src/desktop/main/experience-library/experience-proposal-service.js";
import {
  buildLocalExperience,
  toExperienceDetail,
} from "../src/desktop/main/experience-library/experience-sync-mapping.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import type { MaterialRelationProposalV1 } from "../src/material/material-relations.js";

const ORIGINAL = "Cut p99 latency from 900ms to 120ms across 14 services.";

class FakeLocalSyncStore {
  readonly revisions = { add: () => undefined, remove: () => undefined };
  entity: LocalEntity = {
    entityType: "experience",
    entityId: "exp-1",
    entityVersion: 3,
    localVersion: 2,
    syncStatus: "clean",
    operation: "upsert",
    changedAt: "2026-12-01T00:00:00Z",
    payload: buildLocalExperience("exp-1", "rev-1", {
      category: "work", title: "Backend engineer", content: ORIGINAL,
      organization: "Acme", startDate: "2023-01", tags: ["sync"],
    }, "2026-12-01T00:00:00Z"),
  };
  writes: EnqueueMutation[] = [];

  getEntity(_type: string, id: string): LocalEntity | undefined {
    return id === this.entity.entityId ? this.entity : undefined;
  }

  listEntities(): LocalEntity[] { return [this.entity]; }

  enqueue(mutation: EnqueueMutation): string {
    this.enqueueMany([mutation]);
    return mutation.operationId;
  }

  enqueueMany(mutations: readonly EnqueueMutation[]): string[] {
    for (const mutation of mutations) {
      this.writes.push(mutation);
      this.entity = {
        ...this.entity,
        localVersion: this.entity.localVersion + 1,
        syncStatus: "pending",
        payload: mutation.localPayload ?? mutation.payload,
      };
    }
    return mutations.map((mutation) => mutation.operationId);
  }
}

function setup() {
  const local = new FakeLocalSyncStore();
  const store = local as unknown as LocalSyncStore;
  let betweenReads: (() => Promise<void>) | undefined;
  const proposals = new ExperienceProposalService(
    store,
    new ExperienceMutationExecutor(store, () => undefined),
  );
  // The port has read the body by now, and the proposal has not.
  const later = Object.create(proposals, {
    prepareUpdate: { value: async (...args: Parameters<ExperienceProposalService["prepareUpdate"]>) => {
      const hook = betweenReads;
      betweenReads = undefined;
      await hook?.();
      return proposals.prepareUpdate(...args);
    } },
    discard: { value: (id: string) => proposals.discard(id) },
    executeMany: { value: (ids: string[]) => proposals.executeMany(ids) },
  }) as ExperienceProposalService;
  const port = createExperienceMaterialRelationCommitPort(later, store);
  const body = () => toExperienceDetail(local.entity).currentRevision?.content;
  return { local, proposals, port, body, beforeSnapshot: (hook: () => Promise<void>) => { betweenReads = hook; } };
}

function citation(sectionLabel: string) {
  return {
    schema: "material.citation", version: 1, ownerId: "owner-1", materialId: "mat-1",
    materialHash: "a".repeat(64), materialVersion: 1,
    location: { kind: "section", sectionLabel },
  };
}

function input(citations: unknown[], idempotencyKey = "mat-proposal-1:0") {
  return {
    proposal: { materialId: "mat-1" } as unknown as MaterialRelationProposalV1,
    experienceId: "exp-1",
    citations,
    idempotencyKey,
  };
}

test("approving a material relation keeps the Experience body and appends every citation", async () => {
  const { local, port, body } = setup();
  const first = citation("材料预览 1");
  const second = citation("材料预览 2");

  const receipt = await port.prepare(input([first, second]));
  assert.equal(local.writes.length, 0, "prepare must not write before approval");
  await port.executeMany([receipt.proposalId]);

  const after = body() ?? "";
  assert.ok(after.startsWith(`${ORIGINAL}\n\n`), `original body was replaced: ${JSON.stringify(after)}`);
  assert.ok(after.includes("【材料引用】mat-1"));
  assert.ok(after.includes(JSON.stringify(first)), "first citation missing");
  assert.ok(after.includes(JSON.stringify(second)), "second citation missing");
  assert.equal(local.writes.length, 1);
  assert.equal(local.writes[0]?.payload.source, "import");
  assert.equal(toExperienceDetail(local.entity).title, "Backend engineer");
});

test("a body edited after it was read but before the proposal snapshot is rejected, not overwritten", async () => {
  const { local, proposals, port, body, beforeSnapshot } = setup();
  const edited = "User rewrote this Experience while the relation was being approved.";
  beforeSnapshot(async () => {
    const edit = await proposals.prepareUpdate("exp-1", { content: edited });
    proposals.execute(edit.id);
  });

  await assert.rejects(port.prepare(input([citation("材料预览 1")])), /经历已变化/);

  assert.equal(body(), edited, "concurrent edit was overwritten");
  assert.equal(local.writes.length, 1, "only the user's own edit may be written");
});

test("a body edited between relation prepare and execute is rejected, not overwritten", async () => {
  const { local, proposals, port, body } = setup();
  const receipt = await port.prepare(input([citation("材料预览 1")]));
  const edited = "Edited after the relation proposal was prepared.";
  const edit = await proposals.prepareUpdate("exp-1", { content: edited });
  proposals.execute(edit.id);

  await assert.rejects(port.executeMany([receipt.proposalId]), /经历已变化/);

  assert.equal(body(), edited);
  assert.equal(local.writes.length, 1);
});

test("prepare reuses a live receipt but rebuilds one that was discarded", async () => {
  const { port, body } = setup();
  const first = await port.prepare(input([citation("材料预览 1")]));
  assert.deepEqual(await port.prepare(input([citation("材料预览 1")])), first);

  port.discard?.(first.proposalId);
  const retried = await port.prepare(input([citation("材料预览 1")]));
  assert.notEqual(retried.proposalId, first.proposalId, "discarded receipt was reused");
  await port.executeMany([retried.proposalId]);
  assert.ok(body()?.startsWith(`${ORIGINAL}\n\n【材料引用】mat-1`));
});
