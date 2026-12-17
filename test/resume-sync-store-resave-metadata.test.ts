import assert from "node:assert/strict";
import test from "node:test";

import { ResumeSyncStore } from "../src/desktop/main/resume-library/resume-sync-store.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import { buildDraftSavePayload } from "../src/resume/save/draft-save.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Title and archive state are library metadata the user sets on the Resume itself; saving a
// linked draft again only publishes its content and must not revert them.
function localStore() {
  const entities = new Map<string, Record<string, unknown>>();
  const enqueued: string[] = [];
  const store = {
    resolveCreateIdentity: () => ({ entityId: "resume-1", operationId: "op-1" }),
    getEntity: (_type: string, id: string) => entities.get(id),
    listEntities: () => [...entities.values()],
    enqueue: (operation: { entityId: string; action: string; localPayload: Record<string, unknown> }) => {
      enqueued.push(operation.action);
      entities.set(operation.entityId, {
        entityId: operation.entityId, payload: operation.localPayload, entityVersion: 1,
        operation: "update", syncStatus: "pending", changedAt: new Date().toISOString(),
      });
    },
  };
  return { store: store as unknown as LocalSyncStore, enqueued };
}

async function publishedLinkedDraft() {
  const { ready } = await createReadySaveFixture();
  const local = localStore();
  let link: { resumeId: string; contentHash: string } | null = null;
  const resumes = new ResumeSyncStore(local.store, () => undefined, async () => undefined,
    async (_candidateId, resume) => { link = { resumeId: resume.id, contentHash: resume.contentHash }; });
  const draft = createLocalResumeDraft({ ownerId: "user-1", conversationId: "c1", workspace: ready });
  await resumes.publishNew(buildDraftSavePayload({ draft, expectedRevision: ready.revision }), "key-1");
  const linked = () => ({
    ...draft, cloudLink: { ...link!, syncedAt: "", syncedRevision: ready.revision },
  });
  return { ready, resumes, draft, linked, enqueued: local.enqueued };
}

test("re-saving an unchanged linked draft keeps the library title and archive state", async () => {
  const { ready, resumes, linked } = await publishedLinkedDraft();
  await resumes.rename("resume-1", "字节-前端-v2");
  await resumes.setStatus("resume-1", "archived");

  await resumes.publishExisting(
    buildDraftSavePayload({ draft: linked(), expectedRevision: ready.revision }), "key-2",
  );

  const after = await resumes.getResume("resume-1");
  assert.equal(after.title, "字节-前端-v2");
  assert.equal(after.status, "archived");
});

test("re-saving changed content updates the body but keeps the library metadata", async () => {
  const { ready, resumes, linked } = await publishedLinkedDraft();
  await resumes.rename("resume-1", "字节-前端-v2");
  await resumes.setStatus("resume-1", "archived");
  const changed = structuredClone(ready);
  const bullet = changed.structure.sections.flatMap((section) => section.items)
    .flatMap((item) => item.bullets)[0]!;
  bullet.text = `${bullet.text}（复核）`;
  const draft = { ...linked(), workspace: changed };

  await resumes.publishExisting(
    buildDraftSavePayload({ draft, expectedRevision: changed.revision }), "key-3",
  );

  const after = await resumes.getResume("resume-1");
  assert.equal(after.title, "字节-前端-v2");
  assert.equal(after.status, "archived");
  assert.match(JSON.stringify(after.structured), /（复核）/u);
});
