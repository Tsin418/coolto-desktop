import { randomUUID } from "node:crypto";

import { jdRequirementsHash } from "../../src/match/report-freshness.js";
import { createLocalResumeDraft, appendDraftCheckpoint } from "../../src/resume/draft/projection.js";
import { sha256 } from "../../src/resume/stable-snapshot.js";
import { materialIdForTest } from "./data-restore-material.js";
import { createReadySaveFixture } from "./resume-save-fixture.js";

// The harness puts its Electron stub in place first; computed specifiers keep the main-process
// graph out of the root tsc program.
const { removeHarnessUserData } = await import("./desktop-agent-runtime-harness.js");
const main = "../../src/desktop/main/";
const load = (path: string) => import(`${main}${path}.js`);
const { LocalSyncStore } = await load("sync/local-sync-store");
const { ExperienceSyncStore } = await load("experience-library/experience-sync-store");
const { ExperienceProposalService } = await load("experience-library/experience-proposal-service");
const { ExperienceMutationExecutor } = await load("experience-library/experience-mutation-executor");
const { ExperienceHistoryService } = await load("experience-library/experience-history-service");
const { JdSyncStore } = await load("jd-library/jd-sync-store");
const { ResumeSyncStore } = await load("resume-library/resume-sync-store");
const { ApplicationSyncStore } = await load("application-library/application-sync-store");
const { InterviewSyncStore } = await load("tracker/interview-sync-store");
const { NoteSyncStore } = await load("tracker/note-sync-store");
const { ReminderSyncStore } = await load("tracker/reminder-sync-store");
const { ProfileSyncStore } = await load("profile/profile-sync-store");
const { mergeProfile } = await load("profile/profile-sync-mapping");
const { PreferenceSyncStore } = await load("preference/preference-sync-store");
const { createPreferenceSnapshot } = await load("preference/preference-sync-mapping");
const { ConversationStore } = await load("conversation-store");
const { createElectronResumeDraftRepository } = await load("resume-drafts/electron-draft-repository");
const { createElectronDeliveryResumeFiles } = await load("delivery-resume-files/electron-delivery-resume-files");
const { createElectronApplyDrafts } = await load("apply/electron-apply-drafts");
const { MaterialFileRepository } = await load("material/material-file-repository");
const { createElectronAgentHarness } = await load("agent-task/create-electron-agent-harness");
const { createLocalExportReader } = await load("privacy/local-export-reader");
const { buildLocalBusinessSnapshot } = await load("privacy/local-business-export-snapshot");
const { DataExportService } = await load("privacy/data-export-service");
const { FollowedCompanyRecords } = await load("job-search/followed-company-records");
const { DataRestoreService } = await load("privacy/restore/data-restore-service");
const { MaterialExportService } = await import("../../src/material/material-export.js");

export const API = "local://desktop";
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
export const PASSPHRASE = "a passphrase for the restore test";
export const NOW = "2026-12-02T02:00:00.000Z";

const opened: Array<{ close(): void }> = [];
/** Windows cannot delete a database that is still open. */
export async function closeWorkspaces(): Promise<void> {
  // A test may have closed its own, as a start of the app would find it.
  for (const store of opened) try { store.close(); } catch { /* already closed */ }
  await removeHarnessUserData();
}

/** Every real store of one local user, on the real database and files of the harness. */
export async function openWorkspace(ownerId = `user-${randomUUID()}`) {
  const none = () => undefined;
  const ready = async () => undefined;
  const syncStore = await LocalSyncStore.open(API, ownerId);
  opened.push(syncStore);
  const drafts = createElectronResumeDraftRepository(API, ownerId);
  const deliveryFiles = createElectronDeliveryResumeFiles(API, ownerId);
  const materials = await MaterialFileRepository.openForOwner(ownerId, API);
  const harness = await createElectronAgentHarness(API, ownerId);
  const applyDrafts = createElectronApplyDrafts(API, ownerId);
  const followedCompanies = new FollowedCompanyRecords(API, ownerId);
  const exports = new MaterialExportService(materials);
  const targets = {
    ownerId, apiBaseUrl: API, syncStore, drafts, deliveryFiles, answers: harness.answers, applyDrafts, followedCompanies,
    material: {
      list: () => materials.list(),
      restorePackage: (value: never) => exports.restore(ownerId, value),
    },
  };
  return {
    ownerId, targets, syncStore, drafts, deliveryFiles, materials, answers: harness.answers, applyDrafts, followedCompanies,
    conversations: new ConversationStore(API, ownerId),
    experiences: new ExperienceSyncStore(syncStore, none),
    history: ExperienceHistoryService.open(syncStore),
    experienceEdits: new ExperienceProposalService(
      syncStore, new ExperienceMutationExecutor(syncStore, none)),
    jds: new JdSyncStore(syncStore, none),
    resumes: new ResumeSyncStore(syncStore, none, ready),
    applications: new ApplicationSyncStore(syncStore, none, deliveryFiles),
    interviews: new InterviewSyncStore(syncStore, none),
    notes: new NoteSyncStore(syncStore, none),
    reminders: new ReminderSyncStore(syncStore, none),
    profiles: new ProfileSyncStore(ownerId, syncStore, none),
    preferences: new PreferenceSyncStore(ownerId, syncStore, none),
  };
}

export type Workspace = Awaited<ReturnType<typeof openWorkspace>>;

/** One of everything a person can have in Coolto, with the links between them. */
export async function fillWorkspace(space: Workspace) {
  await space.profiles.getUserProfile();
  const profileEntity = space.profiles.currentEntity();
  space.profiles.enqueueUpdate(profileEntity, mergeProfile(await space.profiles.getUserProfile(), {
    fullName: "林小夏", phone: "13800000000", contactEmail: "lin@example.com",
  }));
  space.preferences.enqueueCreate(randomUUID(), createPreferenceSnapshot(space.ownerId, randomUUID(), {
    key: "resume.tone", value: "direct", scope: { kind: "global" }, priority: 50,
  }, NOW));
  const first = await space.experienceEdits.execute((await space.experienceEdits.prepareCreate({
    category: "work", title: "增长产品经理", organization: "示例科技", content: "负责增长实验。",
    startDate: "2023-01", endDate: "present", tags: ["增长"],
  })).id);
  const experience = (await space.experienceEdits.execute((await space.experienceEdits.prepareUpdate(
    first.experience.id, { content: "负责增长实验，转化率提升 18%。" })).id)).experience;
  const jd = await space.jds.createJd({
    title: "产品经理", rawText: "负责增长产品，要求三年以上经验。", company: "云帆",
    sourceKind: "browser", sourceUrl: "https://jobs.example.com/1",
    requirements: [{ text: "三年以上经验", category: "experience", importance: "high", keywords: ["增长"], v2Importance: "must_have", v2Category: "qualification" }],
  });
  const { savePayload, ready } = await createReadySaveFixture();
  const resume = await space.resumes.publishNew({ ...savePayload("增长产品经理简历"), jdId: jd.id }, randomUUID());
  const file = await space.deliveryFiles.importContent("我的简历.pdf", PDF);
  await space.deliveryFiles.rename(file.id, "投递用简历", "产品方向");
  const applied = await space.applications.createApplication({
    jdId: jd.id, resumeId: resume.id, companyName: "云帆", roleName: "产品经理", deliveryMethod: "manual",
    targetUrl: "https://jobs.example.com/1", appliedAt: NOW,
  });
  await space.applications.transitionApplication(applied.id, { toStatus: "screening", occurredAt: NOW });
  const withFile = await space.applications.createApplication({
    resumeFileId: file.id, companyName: "星河", roleName: "运营", deliveryMethod: "email_fill",
  });
  const interview = await space.interviews.create(applied.id, {
    roundNumber: 1, interviewType: "video", scheduledAt: "2027-01-05T02:00:00.000Z", timezone: "Asia/Shanghai", status: "scheduled",
  });
  await space.notes.create(applied.id, { interviewRoundId: interview.id, noteType: "interview", content: "准备增长案例" });
  await space.reminders.create(applied.id, {
    interviewRoundId: interview.id, title: "准备面试", remindAt: "2027-01-04T02:00:00.000Z", status: "scheduled",
  });
  const conversation = await space.conversations.create();
  const draft = appendDraftCheckpoint(createLocalResumeDraft({
    ownerId: space.ownerId, conversationId: conversation.id, workspace: ready, now: NOW,
  }), "generated", "完成生成", NOW);
  draft.cloudLink = { resumeId: resume.id, contentHash: resume.contentHash, syncedAt: NOW, syncedRevision: ready.revision };
  await space.drafts.save(draft);
  await space.conversations.saveMessages(conversation.id, [
    { role: "user", content: [{ type: "text", text: "帮我改简历" }], timestamp: Date.parse(NOW) },
    { role: "assistant", content: [{ type: "text", text: "好的，已经改好。" }], timestamp: Date.parse(NOW) + 1,
      api: "openai-completions", provider: "mock", model: "mock", stopReason: "stop",
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } },
  ] as never);
  await space.conversations.addResumeArtifact(conversation.id, {
    artifactId: draft.artifactId, checkpointId: draft.checkpoints[0]!.id, title: draft.title, createdAt: NOW,
  });
  await space.conversations.matchReports.add(conversation.id, [{
    jdTitle: jd.title, jdCompany: jd.company,
    report: {
      id: "report-1", jd: {
        jdId: jd.id, jdHash: jd.jdHash, requirementIds: jd.requirements.map(({ id }: { id: string }) => id),
        requirementsHash: jdRequirementsHash(jd.requirements),
      },
      experiences: [{ experienceId: experience.id, revisionId: experience.currentRevisionId, contentHash: sha256(experience.currentRevision.content) }],
      dimensions: [{ dimension: "skills", score: 80, weight: 0.4, rationale: "r" }], finalScore: 80,
      highlights: [], coverageRatio: 1, evidenceCompleteness: 1, expired: false,
      gaps: [{ requirementId: jd.requirements[0].id, requirementText: "三年以上经验", severity: "must_have", explanation: "缺少规模", suggestion: "补充" }],
      meta: { modelId: "m", scorerVersion: "v", generatedAt: NOW },
    },
  }] as never);
  const material = await materialIdForTest(space.materials, space.ownerId, experience.id);
  await space.answers.upsert({
    category: "availability", questionKey: "最快到岗时间", value: "两周内", scopeDomains: ["jobs.example.com"], confirmedAt: NOW,
  });
  await space.followedCompanies.addAll([{
    id: "greenhouse/anthropic", provider: "greenhouse", sourceKey: "anthropic", company: "Anthropic", followedAt: NOW,
  }]);
  await space.applyDrafts.change(jd.id, (value: { way: string; resume: unknown; messages: Record<string, unknown> }) => {
    value.way = "email";
    value.resume = { kind: "file", id: file.id };
    value.messages.email = { subject: "应聘产品经理", body: "您好", by: "user", sources: [], doubts: [], updatedAt: NOW };
  });
  return { experience, jd, resume, file, applied, withFile, interview, conversation, draft, material };
}

/** Exports the workspace through the real export service and returns the text of the file. */
export async function exportWorkspace(
  space: Workspace, path: string, options: Record<string, unknown> = {},
) {
  const scope = { ownerId: space.ownerId, apiBaseUrl: API, scopeDigest: "e".repeat(64) };
  const service = new DataExportService(
    createLocalExportReader(() => undefined, () => space.syncStore),
    { choosePath: async () => path }, () => scope,
    { read: async (_scope: unknown, onDamaged: (count: number) => void) =>
      buildLocalBusinessSnapshot({ source: space.syncStore, accountScopeDigest: scope.scopeDigest, onDamaged }) },
  );
  return service.export({
    includeConversations: true, includeDrafts: true, includeTasks: true,
    includeFiles: true, passphrase: PASSPHRASE, ...options,
  });
}

export function restoreService(space: Workspace, path: string, assertIdle: () => void = () => undefined) {
  return new DataRestoreService({
    chooseFile: async () => path, targets: async () => space.targets, makeRoom: async () => { throw new Error("not needed"); }, assertIdle, quiesce: async () => undefined,
  });
}

/** Chooses, opens and applies the file; returns the counts by kind. */
export async function restoreFrom(space: Workspace, path: string, passphrase = PASSPHRASE) {
  const service = restoreService(space, path);
  const file = await service.choose();
  await service.open(file!.restoreId, passphrase);
  const { counts } = await service.apply(file!.restoreId);
  return Object.fromEntries(counts.map(({ kind, ...count }: { kind: string }) => [kind, count]));
}
