import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { createLocalResumeDraft, updateDraftWorkspace } from "../src/resume/draft/projection.js";
import { buildDraftSavePayload } from "../src/resume/save/draft-save.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";
import { noop, openStore, ready as settled } from "./support/tracker-real-store.js";

const { ResumeSyncStore } = await import("../src/desktop/main/resume-library/resume-sync-store.js");
const { ResumeDraftCloudLinker } = await import("../src/desktop/main/resume-library/resume-draft-cloud-linker.js");
const { ResumeLibraryService } = await import("../src/desktop/main/resume-library/resume-library-service.js");
const { ResumeMaintenanceService } = await import("../src/desktop/main/job-assets/resume-maintenance-service.js");

const root = await mkdtemp(join(tmpdir(), "coolto-resume-maintenance-"));
after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));

async function setup(saved = true) {
  const store = await openStore();
  const drafts = new ResumeDraftFileRepository("user-1", await mkdtemp(join(root, "drafts-")), {
    encode: (value) => Buffer.from(value, "utf8"), decode: (value) => Buffer.from(value).toString("utf8"),
  });
  const linker = new ResumeDraftCloudLinker(drafts);
  const resumes = new ResumeSyncStore(store, noop, settled, (id, resume) => linker.link(id, resume));
  const { ready } = await createReadySaveFixture();
  const draft = createLocalResumeDraft({ ownerId: "user-1", conversationId: "c-1", workspace: ready });
  await drafts.save(draft);
  const resumeId = saved ? (await resumes.publishNew(
    buildDraftSavePayload({ draft, expectedRevision: ready.revision }), "key-1")).id : null;
  const library = new ResumeLibraryService(resumes, drafts);
  return {
    store, drafts, resumes, ready, library, resumeId, artifactId: draft.artifactId,
    service: new ResumeMaintenanceService(resumes, drafts),
    titles: async () => (await library.list()).map((entry) => entry.displayTitle).sort(),
    apply: (id: string) => store.enqueue({
      operationId: crypto.randomUUID(), entityType: "application", entityId: crypto.randomUUID(),
      action: "create", expectedVersion: null, payload: { resumeId: id, companyName: "蓝鲸" },
    }),
  };
}

test("a renamed resume keeps its name in the library, in the local list and after the Agent works on it", async () => {
  const { service, library, drafts, ready, resumeId, artifactId } = await setup();
  await service.rename({ resumeId, artifactId, title: " 蓝鲸 后端 v2 " });
  const [entry] = await library.list();
  assert.deepEqual([entry!.displayTitle, entry!.local!.title], ["蓝鲸 后端 v2", "蓝鲸 后端 v2"]);
  const agentEdit = updateDraftWorkspace(await drafts.get(artifactId), "c-1", { ...ready, revision: ready.revision + 1 });
  assert.equal(agentEdit.title, "蓝鲸 后端 v2");
  await assert.rejects(service.rename({ resumeId, artifactId, title: "  " }), /请填写简历名称/u);
});

test("a draft that was never saved can be renamed too, and is saved under that name", async () => {
  const { service, drafts, ready, titles, artifactId } = await setup(false);
  await service.rename({ artifactId, title: "蓝鲸 后端" });
  assert.deepEqual(await titles(), ["蓝鲸 后端"]);
  const draft = await drafts.get(artifactId);
  assert.equal(buildDraftSavePayload({ draft, expectedRevision: ready.revision }).title, "蓝鲸 后端");
});

test("a copy is an independent draft: saving or editing it leaves the original alone", async () => {
  const { service, resumes, library, drafts, resumeId, artifactId, titles } = await setup();
  const [original] = await titles();
  const { artifactId: copyId } = await service.copy({ resumeId, artifactId, title: `${original}（副本）` });
  assert.deepEqual(await titles(), [original, `${original}（副本）`].sort());
  const copy = await drafts.get(copyId!);
  const source = await drafts.get(artifactId);
  assert.notEqual(copy.workspace.candidateId, source.workspace.candidateId);
  assert.deepEqual([copy.cloudLink, copy.pendingChange, copy.workspace.structure],
    [null, null, source.workspace.structure]);
  const saved = await resumes.publishNew(
    buildDraftSavePayload({ draft: copy, expectedRevision: copy.workspace.revision }), "key-2");
  assert.notEqual(saved.id, resumeId);
  assert.equal((await drafts.get(copyId!)).cloudLink?.resumeId, saved.id);
  assert.equal((await drafts.get(artifactId)).cloudLink?.resumeId, resumeId);
  assert.equal((await library.list()).length, 2);
});

test("a saved resume without a local draft is copied as a saved resume", async () => {
  const { service, resumes, drafts, resumeId, artifactId } = await setup();
  await drafts.delete(artifactId);
  await resumes.setStatus(resumeId!, "archived");
  const copy = await service.copy({ resumeId, title: "副本" });
  const [before, after] = [await resumes.getResume(resumeId!), await resumes.getResume(copy.resumeId!)];
  assert.notEqual(after.id, before.id);
  assert.deepEqual([after.title, after.status, after.contentHash], ["副本", "active", before.contentHash]);
});

test("deleting removes the saved resume and its draft, only after the confirmation", async () => {
  const { service, store, library, drafts, resumeId, artifactId } = await setup();
  const prepared = await service.prepareDelete({ resumeId, artifactId });
  assert.equal(prepared.applications, 0);
  assert.equal((await library.list()).length, 1);
  await service.executeDelete(prepared.id);
  assert.deepEqual(await library.list(), []);
  assert.equal(store.getEntity("resume", resumeId!)?.operation, "delete");
  await assert.rejects(drafts.get(artifactId), /不存在/u);
  await assert.rejects(service.executeDelete(prepared.id), /确认内容已失效/u);
});

test("a resume used in an application is never deleted, also when it is used after the question", async () => {
  const { service, apply, library, resumeId, artifactId } = await setup();
  const prepared = await service.prepareDelete({ resumeId, artifactId });
  apply(resumeId!);
  await assert.rejects(service.executeDelete(prepared.id), /已用于投递/u);
  assert.equal((await service.prepareDelete({ resumeId, artifactId })).applications, 1);
  assert.equal((await library.list()).length, 1);
});

test("a resume that changed after the question has to be confirmed again", async () => {
  const { service, resumes, library, resumeId, artifactId } = await setup();
  const prepared = await service.prepareDelete({ resumeId, artifactId });
  await resumes.rename(resumeId!, "新名字");
  await assert.rejects(service.executeDelete(prepared.id), /简历已变化/u);
  assert.equal((await library.list()).length, 1);
});

test("resumes carry the job and company they were made for, and archived ones leave the local list", async () => {
  const { library, resumes, drafts, ready, resumeId } = await setup();
  const { withTargetJob, sidebarDrafts } = await import("../src/desktop/main/job-assets/resume-targets.js");
  const { summarizeDraft } = await import("../src/resume/draft/projection.js");
  const jdId = ready.sourceSnapshot.jd!.id;
  const job = { id: jdId, title: "后端工程师", company: "蓝鲸科技", status: "archived" };
  const jds = { listJds: async (options?: { includeArchived?: boolean }) =>
    ({ items: options?.includeArchived ? [job] : [], nextCursor: null }) } as never;
  const [entry] = await withTargetJob(await library.list(), jds);
  assert.deepEqual(entry!.target, { title: "后端工程师", company: "蓝鲸科技" });
  const list = async () => sidebarDrafts((await drafts.list()).map(summarizeDraft), { jds, resumes });
  assert.deepEqual((await list()).map((draft) => draft.jdCompany), ["蓝鲸科技"]);
  await resumes.setStatus(resumeId!, "archived");
  assert.deepEqual(await list(), []);
});
