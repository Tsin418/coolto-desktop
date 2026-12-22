import assert from "node:assert/strict";
import test from "node:test";

import { MAX_ACTIVE_RESUMES } from "../src/desktop/main/asset-capacity.js";
import { noop, openStore, putAsset, ready } from "./support/tracker-real-store.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const { ResumeSyncStore } = await import("../src/desktop/main/" + "resume-library/resume-sync-store.js");

async function payloadWith(title: string) {
  const { proposalBuilder, ready: draft } = await createReadySaveFixture();
  return proposalBuilder.build({
    candidateId: draft.candidateId, expectedRevision: draft.revision, title, mode: "new_resume",
  });
}

test("a save refused because the library is full works after making room, also under a new title", async () => {
  const store = await openStore();
  const resumes = new ResumeSyncStore(store, noop, ready, async () => undefined);
  for (let index = 0; index < MAX_ACTIVE_RESUMES; index += 1) putAsset(store, "resume", `resume-${index}`, { title: `r${index}`, status: "active" });
  await assert.rejects(resumes.publishNew(await payloadWith("第一版"), "same-draft-revision"), /上限|最多|已满/u);
  store.enqueue({
    operationId: crypto.randomUUID(), entityType: "resume", entityId: "resume-0", action: "delete",
    expectedVersion: store.getEntity("resume", "resume-0")!.entityVersion, payload: {}, localPayload: {},
  });
  const saved = await resumes.publishNew(await payloadWith("换一个名字"), "same-draft-revision");
  assert.equal(saved.title, "换一个名字");
});

test("a save whose link to the draft failed is finished by the retry, with what the user chose last", async () => {
  const store = await openStore();
  let broken = true;
  const resumes = new ResumeSyncStore(store, noop, ready, async () => {
    if (broken) throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
  });
  await assert.rejects(resumes.publishNew(await payloadWith("第一版"), "draft-revision"), /ENOSPC/u);
  broken = false;
  const saved = await resumes.publishNew(await payloadWith("换一个名字"), "draft-revision");
  const live = store.listEntities("resume");
  assert.equal(live.length, 1, "one resume, not two");
  assert.deepEqual([live[0]!.entityId, live[0]!.payload.title], [saved.id, "换一个名字"]);
});
