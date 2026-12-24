import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { matchReportStaleReason } from "../src/match/report-freshness.js";
import { sha256, stableStringify } from "../src/resume/stable-snapshot.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { MATERIAL_BYTES } from "./support/data-restore-material.js";
import {
  API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, PASSPHRASE, PDF, restoreFrom, restoreService,
} from "./support/data-restore-workspace.js";

const { ConversationRecords } = await import("../src/desktop/main/" + "privacy/conversation-records.js");
const folder = await mkdtemp(join(tmpdir(), "coolto-restore-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

const old = await openWorkspace();
const saved = await fillWorkspace(old);
const file = join(folder, "backup.coolto-export.json");
const result = await exportWorkspace(old, file);

const BUSINESS = [
  "experience", "job_description", "resume", "application", "application_status_event",
  "interview_round", "application_note", "reminder", "user_preference",
] as const;
type Space = typeof old;
const payloads = (space: Space, type: string) => space.syncStore.listEntities(type)
  .filter((entity: any) => entity.operation !== "delete")
  .map((entity: any) => entity.payload).sort((a: any, b: any) => a.id.localeCompare(b.id));
/** Only what names the local user or the stored copy of the original resume may differ. */
const plain = (value: unknown, space: Space, fileId: string) =>
  JSON.parse(JSON.stringify(value).replaceAll(space.ownerId, "OWNER").replaceAll(fileId, "FILE"));

test("an export restores into an empty workspace of another computer, complete and usable", async () => {
  assert.deepEqual([result.status, result.unreadable], ["exported", 0]);
  const fresh = await openWorkspace();
  const counts = await restoreFrom(fresh, file);
  for (const [kind, added] of Object.entries({
    profile: 1, preference: 1, experience: 1, jd: 1, resume: 1, application: 2, interview: 1, note: 1,
    reminder: 1, draft: 1, conversation: 1, material: 1, delivery_file: 1, answer: 1, apply_draft: 1, followed_company: 1,
  })) assert.deepEqual(counts[kind], { added, existing: 0, invalid: 0, noRoom: 0 }, kind);

  const [copy] = await fresh.deliveryFiles.list();
  assert.equal(copy!.note, "产品方向");
  assert.deepEqual([copy!.title, copy!.originalFilename, copy!.preferred], ["投递用简历", "我的简历.pdf", true]);
  assert.deepEqual(Buffer.from(await fresh.deliveryFiles.content(copy!.id)), PDF);
  for (const type of BUSINESS) {
    assert.deepEqual(plain(payloads(fresh, type), fresh, copy!.id), plain(payloads(old, type), old, saved.file.id), type);
  }
  assert.deepEqual(await fresh.followedCompanies.all(), await old.followedCompanies.all());
  const letter = await fresh.applyDrafts.get(saved.jd.id);
  assert.equal(letter.messages.email!.body, "您好");
  assert.deepEqual(letter.resume, { kind: "file", id: copy!.id }, "the original resume has a new id here");
  // Read through the stores the pages use, not only as rows.
  assert.equal((await fresh.applications.getApplication(saved.applied.id)).status, "screening");
  assert.equal((await fresh.applications.getApplication(saved.withFile.id)).resumeFileId, copy!.id);
  assert.equal((await fresh.notes.list(saved.applied.id))[0].interviewRoundId, saved.interview.id);
  assert.equal((await fresh.experiences.getExperience(saved.experience.id)).currentRevision.content, "负责增长实验，转化率提升 18%。");
  const texts = async (space: Space) => (await space.history.list({ experienceId: saved.experience.id })).items;
  assert.deepEqual((await texts(fresh)).map((item: any) => item.content), ["负责增长实验，转化率提升 18%。", "负责增长实验。"]);
  assert.deepEqual(await texts(fresh), await texts(old));
  assert.equal((await fresh.resumes.getResume(saved.resume.id)).contentHash, saved.resume.contentHash);
  assert.equal((await fresh.profiles.getUserProfile()).fullName, "林小夏");
  assert.equal((await fresh.preferences.listPreferences()).length, 1);

  const conversation = await fresh.conversations.get(saved.conversation.id);
  assert.deepEqual(conversation, await old.conversations.get(saved.conversation.id));
  const [stored] = conversation.matchReports!;
  assert.equal(stored!.gaps[0]!.explanation, "缺少规模");
  // The report still describes the restored JD and experience, so the page does not call it outdated.
  assert.equal(await matchReportStaleReason(
    (await new ConversationRecords(API, fresh.ownerId).all()).records[0].matchReports[0].report, fresh.jds, fresh.experiences,
  ), undefined);
  assert.deepEqual(await fresh.conversations.loadMessages(saved.conversation.id),
    await old.conversations.loadMessages(saved.conversation.id));

  const material = await fresh.materials.get(saved.material);
  assert.deepEqual(Buffer.from(material!.bytes), MATERIAL_BYTES);
  assert.equal(material!.asset.identity.ownerId, fresh.ownerId);
  assert.equal(material!.relations[0]!.citations[0]!.ownerId, fresh.ownerId);
  assert.deepEqual((await fresh.answers.all()).map(({ value, scopeDomains }: any) => ({ value, scopeDomains })),
    [{ value: "两周内", scopeDomains: ["jobs.example.com"] }]);
});

test("the longest answer that can be saved comes back whole", async () => {
  const [from, to] = [await openWorkspace(), await openWorkspace()];
  await from.answers.upsert({ category: "self_introduction", questionKey: "自我介绍", value: "字".repeat(4_000), scopeDomains: [], confirmedAt: new Date().toISOString() });
  const long = join(folder, "long-answer.coolto-export.json");
  await exportWorkspace(from, long);
  await restoreFrom(to, long);
  assert.deepEqual((await to.answers.all()).map(({ value }: any) => value.length), [4_000]);
});

test("a restored draft belongs to the user here and keeps a fingerprint the Agent accepts", async () => {
  const fresh = await openWorkspace();
  await restoreFrom(fresh, file);
  const draft = await fresh.drafts.get(saved.draft.artifactId);
  assert.equal(draft.ownerId, fresh.ownerId);
  assert.equal(draft.cloudLink!.resumeId, saved.resume.id);
  assert.deepEqual(draft.conversationIds, [saved.conversation.id]);
  for (const { sourceSnapshot } of [draft.workspace, draft.checkpoints[0]!.workspace]) {
    const { capturedAt: _at, sourceFingerprint, ...covered } = sourceSnapshot;
    assert.equal(sourceSnapshot.profile.userId, fresh.ownerId);
    assert.equal(sourceFingerprint, sha256(stableStringify(covered)));
  }
  assert.doesNotMatch(JSON.stringify(draft), new RegExp(saved.draft.workspace.sourceSnapshot.sourceFingerprint, "u"));
  assert.deepEqual(draft.workspace.structure, saved.draft.workspace.structure);
});

test("restoring twice changes nothing the second time", async () => {
  const fresh = await openWorkspace();
  await restoreFrom(fresh, file);
  const before = BUSINESS.map((type) => payloads(fresh, type));
  const counts = await restoreFrom(fresh, file);
  for (const [kind, count] of Object.entries(counts)) {
    assert.equal((count as any).added, 0, kind);
    assert.equal((count as any).invalid, 0, kind);
  }
  assert.deepEqual(BUSINESS.map((type) => payloads(fresh, type)), before);
  assert.equal((await fresh.conversations.list()).length, 1);
  assert.equal((await fresh.drafts.list()).length, 1);
});

test("nothing that is already here is changed, and what was deleted here comes back", async () => {
  const other = await openWorkspace();
  await restoreFrom(other, file);
  await other.profiles.getUserProfile();
  const { mergeProfile } = await import("../src/desktop/main/" + "profile/profile-sync-mapping.js");
  other.profiles.enqueueUpdate(other.profiles.currentEntity(),
    mergeProfile(await other.profiles.getUserProfile(), { fullName: "另一个名字" }));
  await other.conversations.rename(saved.conversation.id, "改过的标题");
  await other.applications.deleteApplication(saved.applied.id);
  await other.drafts.delete(saved.draft.artifactId);
  const own = await other.experiences.createExperience({
    category: "project", title: "本机自己的经历", content: "只在这台电脑上。", startDate: null, endDate: null, tags: [],
  } as never);

  const counts = await restoreFrom(other, file);
  assert.equal((await other.profiles.getUserProfile()).fullName, "另一个名字");
  assert.equal((await other.conversations.get(saved.conversation.id)).title, "改过的标题");
  assert.equal((await other.experiences.getExperience(own.id)).title, "本机自己的经历");
  assert.deepEqual([counts.application.added, counts.application.existing], [1, 1]);
  assert.deepEqual([counts.interview.added, counts.note.added, counts.reminder.added, counts.draft.added], [1, 1, 1, 1]);
  assert.equal((await other.applications.getApplication(saved.applied.id)).status, "screening");
  assert.equal((await other.drafts.get(saved.draft.artifactId)).title, saved.draft.title);
});

test("files that cannot be restored say why, and leave the workspace alone", async () => {
  const fresh = await openWorkspace();
  const text = await readFile(file, "utf8");
  const envelope = JSON.parse(text);
  const cases: Array<[string, string, string, RegExp]> = [
    ["wrong passphrase", text, "not the passphrase", /密码不正确/u],
    ["cut off", text.slice(0, -400), PASSPHRASE, /已损坏或不完整/u],
    ["changed body", text.replace(envelope.payload, `AAAA${envelope.payload.slice(4)}`), PASSPHRASE, /密码不正确|已损坏/u],
    ["newer format", JSON.stringify({ ...envelope, schemaVersion: 2 }), PASSPHRASE, /更新版本的 Coolto/u],
    ["another file", JSON.stringify({ hello: "world" }), PASSPHRASE, /不是 Coolto 的数据导出文件/u],
    ["not JSON", "%PDF-1.4", PASSPHRASE, /不是 Coolto 的数据导出文件/u],
  ];
  for (const [name, content, passphrase, message] of cases) {
    const path = join(folder, "broken.json");
    await writeFile(path, content);
    await assert.rejects(restoreFrom(fresh, path, passphrase), message, name);
  }
  assert.equal(fresh.syncStore.listEntities("experience").length, 0);
  // The right passphrase still works after a wrong one, without choosing the file again.
  const service = restoreService(fresh, file);
  const chosen = await service.choose();
  await assert.rejects(service.open(chosen!.restoreId, "not the passphrase"), /密码不正确/u);
  assert.ok((await service.open(chosen!.restoreId, PASSPHRASE)).counts.length > 0);
});

test("an application noted with only company and role, its contact and its offer come back", async () => {
  const { ApplicationProposalService } = await import(
    "../src/desktop/main/" + "application-library/application-proposal-service.js");
  const from = await openWorkspace();
  const proposals = new ApplicationProposalService(from.syncStore, from.applications);
  const created = await proposals.execute((await proposals.prepareCreate({
    jdId: null, resumeId: null, resumeFileId: null, companyName: "远山", roleName: "测试工程师",
    deliveryMethod: "referral", contact: "HR 王女士", referralCode: "A1",
  })).id);
  const offer = { ...emptyOffer(), salary: 30_000, salaryMonths: 15, city: "杭州", replyBy: "2027-01-08" };
  const { jdId } = await from.applications.getApplication(created.id);
  await from.applications.updateApplication(created.id, {
    jdId, resumeId: null, resumeFileId: null, companyName: "远山", roleName: "测试工程师", deliveryMethod: "referral",
    targetUrl: null, appliedAt: null, pendingConfirmation: false, companyBusiness: null, roleSummary: null,
    companyCulture: null, rejectionReason: null, offer,
  });
  const backup = join(folder, "named-only.coolto-export.json");
  await exportWorkspace(from, backup);
  const fresh = await openWorkspace();
  const counts = await restoreFrom(fresh, backup);
  assert.deepEqual([counts.jd!.added, counts.application!.added, counts.application!.invalid], [1, 1, 0]);
  const restored = await fresh.applications.getApplication(created.id);
  assert.deepEqual([restored.jdId, restored.contact, restored.referralCode, restored.deliveryMethod, restored.offer],
    [jdId, "HR 王女士", "A1", "referral", offer]);
  assert.equal((await fresh.jds.getJd(jdId)).rawText, "");
});

test("a writing style already chosen here is not replaced by the preference in the file", async () => {
  const other = await openWorkspace();
  const own = await other.profiles.getUserProfile();
  other.profiles.enqueueUpdate(other.profiles.currentEntity(), { ...own, resumeStyle: "restrained" });
  const counts = await restoreFrom(other, file);
  assert.deepEqual([counts.preference.added, counts.preference.existing], [0, 1]);
  assert.equal((await other.preferences.listPreferences()).length, 0);
});

test("followed companies that cannot be read are reported, and a damaged one is left out", async () => {
  const [from, to] = [await openWorkspace(), await openWorkspace()];
  const company = { id: "x", provider: "teamtailor", sourceKey: "evil.test/../x", company: "X", followedAt: "2026-12-02T02:00:00.000Z" };
  const { planFollowedCompanyRestore } = await import("../src/desktop/main/" + "privacy/restore/followed-company-plan.js");
  const many = Array.from({ length: 31 }, (_, index) => ({ ...company, provider: "greenhouse", sourceKey: `company-${index}` }));
  const plan = await planFollowedCompanyRestore({ content: { followedCompanies: [company, ...many] }, targets: to.targets } as never);
  assert.deepEqual(plan.counts, [{ kind: "followed_company", added: 30, existing: 0, invalid: 1, noRoom: 1 }]);
  await plan.write();
  assert.equal((await to.followedCompanies.all()).length, 30);

  const { app } = await import("electron");
  const { localScopeKey } = await import("../src/privacy/local-scope.js");
  const state = join(app.getPath("userData"), "job-search", localScopeKey(API, from.ownerId), "state.coolto");
  await from.followedCompanies.addAll([{ ...company, id: "greenhouse/a", provider: "greenhouse", sourceKey: "a" }]);
  await writeFile(state, "damaged");
  const path = join(folder, "damaged-companies.coolto-export.json");
  assert.equal((await exportWorkspace(from, path)).unreadable, 1);
});
