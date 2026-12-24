import assert from "node:assert/strict";
import test from "node:test";

import type { DeliveryResumeFile } from "../src/delivery-resume-files/types.js";
import type { ApplicationRecord, ApplicationUpdateInput } from "../src/tracker/types.js";
import { deleteAsset, noop, openStore, putAsset } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { ApplicationProposalService } = await import(
  "../src/desktop/main/application-library/application-proposal-service.js"
);
const { parseApplicationCreate, parseApplicationUpdate } = await import(
  "../src/desktop/main/application-library/application-ipc-validation.js"
);

const FILE_HASH = "f".repeat(64);
const RESUME_HASH = "a".repeat(64);
const CHANGED = /这个岗位或简历刚刚变化了/u;

function file(id: string, title: string, sha256 = FILE_HASH): DeliveryResumeFile {
  return {
    id, title, originalFilename: `${title}.pdf`, type: "pdf", mimeType: "application/pdf",
    sizeBytes: 10, sha256, preferred: true, slot: 1,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

async function setup() {
  const store = await openStore();
  putAsset(store, "job_description", "jd-1", { title: "Backend", company: "Acme" });
  putAsset(store, "resume", "res-1", { title: "Library resume", contentHash: RESUME_HASH });
  const files = [file("file-1", "My own CV")];
  const applications = new ApplicationSyncStore(store, noop, { list: async () => files });
  const proposals = new ApplicationProposalService(store, applications);
  return { store, files, applications, proposals };
}

const create = (value: object) => parseApplicationCreate({
  jdId: "jd-1", companyName: "Acme", roleName: "Backend", deliveryMethod: "manual", ...value,
});

function changes(record: ApplicationRecord, value: Partial<ApplicationUpdateInput> = {}): ApplicationUpdateInput {
  return {
    jdId: record.jdId, resumeId: record.resumeId, companyName: record.companyName,
    roleName: record.roleName, deliveryMethod: record.deliveryMethod, targetUrl: record.targetUrl,
    appliedAt: record.appliedAt, pendingConfirmation: false, companyBusiness: null,
    roleSummary: null, companyCulture: null, rejectionReason: null, ...value,
  };
}

test("an application can use an original resume file, frozen by its title and file hash", async () => {
  const { applications, proposals } = await setup();
  assert.deepEqual((await applications.listReferenceOptions()).files,
    [{ id: "file-1", title: "My own CV", type: "pdf", preferred: true }]);

  const proposal = await proposals.prepareCreate(create({ resumeFileId: "file-1" }));
  assert.equal(proposal.resume?.title, "My own CV");
  assert.equal(proposal.resume?.file, true);
  assert.equal(proposal.resumeContentHashSnapshot, FILE_HASH);
  const saved = await proposals.execute(proposal.id) as ApplicationRecord;
  assert.equal(saved.resumeFileId, "file-1");
  assert.equal(saved.resumeId, null);
  assert.equal(saved.resumeTitleSnapshot, "My own CV");
  assert.equal(saved.resumeContentHashSnapshot, FILE_HASH);
});

test("the same job and file is reported as a duplicate; another resume is not", async () => {
  const { proposals } = await setup();
  await proposals.execute((await proposals.prepareCreate(create({ resumeFileId: "file-1" }))).id);
  assert.equal((await proposals.prepareCreate(create({ resumeFileId: "file-1" }))).duplicate?.count, 1);
  assert.equal((await proposals.prepareCreate(create({ resumeId: "res-1" }))).duplicate, null);
});

test("at most one resume, from the library or a file, and it must exist", async () => {
  const { proposals } = await setup();
  assert.equal((await proposals.prepareCreate(create({}))).resume, null, "no resume was sent");
  await assert.rejects(proposals.prepareCreate(create({ resumeId: "res-1", resumeFileId: "file-1" })),
    /只能选择一份实际投递的简历/u);
  await assert.rejects(proposals.prepareCreate(create({ resumeFileId: "gone" })), /不存在/u);
});

test("a file renamed or deleted between review and confirm stops the save", async () => {
  const renamed = await setup();
  const first = await renamed.proposals.prepareCreate(create({ resumeFileId: "file-1" }));
  renamed.files[0] = file("file-1", "Renamed");
  await assert.rejects(renamed.proposals.execute(first.id), CHANGED);

  const deleted = await setup();
  const second = await deleted.proposals.prepareCreate(create({ resumeFileId: "file-1" }));
  deleted.files.length = 0;
  await assert.rejects(deleted.proposals.execute(second.id), CHANGED);
});

test("the frozen file title and hash survive a rename, an edit and the file's deletion", async () => {
  const { files, applications, proposals } = await setup();
  const saved = await proposals.execute(
    (await proposals.prepareCreate(create({ resumeFileId: "file-1" }))).id) as ApplicationRecord;
  files[0] = file("file-1", "Renamed later");
  // An editor that does not know about files (mail processing) leaves the field out: it stays.
  const edited = await proposals.execute((await proposals.prepareUpdate(saved.id,
    changes(saved, { companyName: "Acme Corp" }))).id) as ApplicationRecord;
  assert.equal(edited.companyName, "Acme Corp");
  assert.equal(edited.resumeFileId, "file-1");
  assert.equal(edited.resumeTitleSnapshot, "My own CV");
  assert.equal(edited.resumeContentHashSnapshot, FILE_HASH);

  files.length = 0;
  const later = await proposals.execute((await proposals.prepareUpdate(saved.id,
    changes(edited, { roleName: "Backend II" }))).id) as ApplicationRecord;
  assert.equal(later.roleName, "Backend II");
  assert.equal(later.resumeTitleSnapshot, "My own CV");
  const moved = await proposals.execute((await proposals.prepareTransition(saved.id,
    { toStatus: "screening" })).id) as ApplicationRecord;
  assert.equal(moved.status, "screening");
  assert.equal(moved.resumeContentHashSnapshot, FILE_HASH);
  assert.equal((await applications.getApplication(saved.id)).resumeFileId, "file-1");
});

test("correcting the link switches between a file and a library resume and refreezes the hash", async () => {
  const { proposals } = await setup();
  const saved = await proposals.execute(
    (await proposals.prepareCreate(create({ resumeId: "res-1" }))).id) as ApplicationRecord;
  const input = parseApplicationUpdate({ applicationId: saved.id,
    changes: changes(saved, { resumeId: null, resumeFileId: "file-1" }) });
  const review = await proposals.prepareUpdate(input.applicationId, input.changes);
  assert.equal(review.previousResume?.title, "Library resume");
  assert.equal(review.resume?.title, "My own CV");
  const toFile = await proposals.execute(review.id) as ApplicationRecord;
  assert.deepEqual([toFile.resumeId, toFile.resumeFileId, toFile.resumeContentHashSnapshot],
    [null, "file-1", FILE_HASH]);

  const back = await proposals.prepareUpdate(saved.id, changes(toFile, { resumeId: "res-1" }));
  assert.equal(back.previousResume?.title, "My own CV");
  const toLibrary = await proposals.execute(back.id) as ApplicationRecord;
  assert.deepEqual([toLibrary.resumeId, toLibrary.resumeFileId, toLibrary.resumeContentHashSnapshot],
    ["res-1", null, RESUME_HASH]);
});

// Both used to fail with "引用资产 … 不存在": the application could never move or be deleted.
test("an application whose job or resume is gone can still move, be edited and be deleted", async () => {
  const { store, proposals } = await setup();
  const saved = await proposals.execute(
    (await proposals.prepareCreate(create({ resumeId: "res-1" }))).id) as ApplicationRecord;
  deleteAsset(store, "resume", "res-1");
  deleteAsset(store, "job_description", "jd-1");
  const moved = await proposals.execute((await proposals.prepareTransition(saved.id,
    { toStatus: "screening" })).id) as ApplicationRecord;
  assert.equal(moved.status, "screening");
  const edited = await proposals.execute((await proposals.prepareUpdate(saved.id,
    changes(moved, { companyName: "Acme Corp" }))).id) as ApplicationRecord;
  assert.deepEqual([edited.companyName, edited.jdTitleSnapshot, edited.resumeTitleSnapshot],
    ["Acme Corp", "Backend", "Library resume"]);
  const gone = await proposals.execute((await proposals.prepareDelete(saved.id)).id);
  assert.ok(!("companyName" in gone));
});

test("a corrected link says which company each job belongs to", async () => {
  const { store, proposals } = await setup();
  putAsset(store, "job_description", "jd-2", { title: "Backend", company: "Umbrella" });
  const first = await proposals.prepareCreate(create({ resumeFileId: "file-1" }));
  assert.deepEqual(first.jd, { id: "jd-1", title: "Backend", company: "Acme" });
  const saved = await proposals.execute(first.id) as ApplicationRecord;
  const review = await proposals.prepareUpdate(saved.id, changes(saved, { jdId: "jd-2" }));
  assert.deepEqual([review.previousJd?.company, review.jd?.company], ["Acme", "Umbrella"]);
  const unnamed = await proposals.execute(review.id) as ApplicationRecord;
  assert.equal(unnamed.jdTitleSnapshot, "Backend");
});
