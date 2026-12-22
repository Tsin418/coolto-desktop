import assert from "node:assert/strict";
import test from "node:test";

import { appendDraftCheckpoint, createLocalResumeDraft } from "../src/resume/draft/projection.js";
import { buildExportAad } from "../src/privacy/export-canonical.js";
import { decryptExportPayload } from "../src/privacy/export-crypto.js";
import { buildExportPackage } from "../src/privacy/export-package.js";
import type { ExportLocalPayload } from "../src/privacy/export-types.js";
import type { MatchReportEntry } from "../src/match/report-store.js";
import { newConversationStore, removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Loaded after the harness has put its Electron stub in place; computed specifiers keep the
// main-process graph out of the root tsc program.
const main = "../src/desktop/main/";
const { createLocalExportReader } = await import(`${main}privacy/local-export-reader.js`);
const { createElectronResumeDraftRepository } =
  await import(`${main}resume-drafts/electron-draft-repository.js`);

test.after(removeHarnessUserData);

const API = "https://api.example";
const OWNER = "owner-a";
const PASSPHRASE = "export passphrase for a test";
const NOW = "2026-12-02T02:00:00.000Z";

/** What the user finds in the file after opening it with the passphrase. */
async function exported(local: ExportLocalPayload): Promise<any> {
  const envelope = await buildExportPackage({
    snapshot: null, accountScopeDigest: "d".repeat(64), local, mode: "offline_stale",
    passphrase: PASSPHRASE, includeConversations: true, includeDrafts: true, includeTasks: true, includeFiles: false,
  });
  const { body, rootSha256 } = envelope.manifest;
  const aad = buildExportAad(envelope.format, envelope.exportId, envelope.scope, envelope.snapshot, body, rootSha256);
  const plain = await decryptExportPayload({ ...envelope.encryption, payload: envelope.payload }, PASSPHRASE, aad);
  return JSON.parse(plain.toString("utf8")).local;
}

const read = async (include: { conversations?: boolean; drafts?: boolean }): Promise<ExportLocalPayload> =>
  (await createLocalExportReader(() => undefined, () => undefined).read({
    apiBaseUrl: API, ownerId: OWNER, includeTasks: false, includeFiles: false,
    includeConversations: include.conversations === true, includeDrafts: include.drafts === true,
  })).payload;

/** A real draft with a checkpoint, an AI change waiting for the user and a saved resume. */
async function realDraft() {
  const { ready } = await createReadySaveFixture();
  const draft = appendDraftCheckpoint(createLocalResumeDraft({
    ownerId: OWNER, conversationId: "conversation-1", workspace: ready, now: NOW,
  }), "generated", "first version", NOW);
  draft.pendingChange = {
    id: "change-1", createdAt: NOW, summary: "shorter", changedBulletIds: ["bullet-work"],
    base: structuredClone(ready), proposed: structuredClone(ready),
  };
  draft.cloudLink = { resumeId: "resume-1", contentHash: "a".repeat(64), syncedAt: NOW, syncedRevision: 1 };
  return draft;
}

test("resume drafts are exported whole, without the owner's internal id", async () => {
  const draft = await realDraft();
  assert.ok(draft.workspace.sourceSnapshot.profile.userId, "a real draft names its user");
  await createElectronResumeDraftRepository(API, OWNER).save(draft);
  const [saved] = (await exported(await read({ drafts: true }))).drafts;

  assert.doesNotMatch(JSON.stringify(saved), /"(?:userId|ownerId)"/u);
  // Nothing else is missing: put the ids back and each part is the draft's own again.
  const { userId } = draft.workspace.sourceSnapshot.profile;
  const plain = JSON.parse(JSON.stringify(draft));
  for (const workspace of [saved.workspace, saved.checkpoints[0].workspace, saved.pendingChange.base, saved.pendingChange.proposed]) {
    workspace.sourceSnapshot.profile.userId = userId;
  }
  for (const part of ["artifactId", "title", "workspace", "checkpoints", "pendingChange", "cloudLink"]) {
    assert.deepEqual(saved[part], plain[part], part);
  }
});

test("a forbidden field at any depth of a draft neither blocks the export nor reaches the file", async () => {
  const draft = await realDraft() as any;
  const names = ["user_id", "accessToken", "Password", "cookies", "absolutePath", "sessionCookie", "browser_dom"];
  const hosts = [
    draft.workspace, draft.workspace.structure.sections[0], draft.workspace.bindings?.[0],
    draft.checkpoints[0], draft.checkpoints[0].workspace.sourceSnapshot.experiences[0],
    draft.pendingChange, draft.pendingChange.proposed.structure, draft.cloudLink,
  ].filter(Boolean);
  assert.ok(hosts.length >= 7);
  for (const host of hosts) for (const name of names) host[name] = { nested: "must-not-leave" };
  await createElectronResumeDraftRepository(API, OWNER).save(draft);
  const { drafts } = await exported(await read({ drafts: true }));
  assert.ok(drafts.some((item: any) => item.artifactId === draft.artifactId));
  assert.doesNotMatch(JSON.stringify(drafts), /must-not-leave/u);
});

test("the last check before the file is written still refuses a forbidden field", async () => {
  for (const name of ["userId", "ownerId", "accessToken", "cookies", "absolutePath"]) {
    await assert.rejects(exported({ drafts: [{ workspace: { deep: [{ [name]: "x" }] } }] }), /禁止字段/u);
  }
});

test("a conversation with a resume, an import and a match report can be exported", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  const timestamp = Date.parse(NOW);
  await store.saveMessages(id, [{ role: "user", content: "match this job", timestamp }] as never);
  const { ready } = await createReadySaveFixture();
  await store.addResumeArtifact(id, {
    artifactId: "8a5b7c1e-0000-4000-8000-000000000002", checkpointId: null, title: "Resume", createdAt: NOW,
    workspaceStatus: ready.status,
  });
  await store.addExperienceImportResult(id, {
    proposalId: "import-1", sourceLabel: "cv.pdf", failed: [], skippedDuplicateCount: 0,
    saved: [{ clientId: "c-1", experienceId: "exp-1", title: "Engineer" }], completedAt: NOW,
  });
  await store.matchReports.add(id, [matchReport()]);
  const conversations = (await exported(await read({ conversations: true }))).conversations;
  const saved = conversations.find((item: any) => item.id === id);
  assert.equal(saved.messages[0].content, "match this job");
  assert.equal(saved.resumeArtifacts.length, 1);
  assert.equal(saved.experienceImportArtifacts[0].saved[0].title, "Engineer");
  assert.equal(saved.matchReports[0].gaps[0].explanation, "no Vue project");
});

function matchReport(): MatchReportEntry {
  return {
    jdTitle: "Engineer", jdCompany: "Acme",
    report: {
      id: "report-1", jd: { jdId: "jd-1", jdHash: "h", requirementIds: ["req-1"] },
      experiences: [{ experienceId: "exp-1", revisionId: "rev-1", contentHash: "c" }],
      dimensions: [{ dimension: "skills", score: 80, weight: 0.4, rationale: "r" }], finalScore: 80,
      highlights: [{
        requirementId: "req-1", requirementText: "Vue", summary: "s",
        evidence: [{ experienceId: "exp-1", revisionId: "rev-1", revisionContentHash: "c", sourceQuote: "q" }],
      }],
      gaps: [{
        requirementId: "req-1", requirementText: "Vue", severity: "must_have",
        explanation: "no Vue project", suggestion: "add one",
      }],
      coverageRatio: 1, evidenceCompleteness: 1, expired: false,
      meta: { modelId: "m", scorerVersion: "v", generatedAt: NOW },
    },
  };
}
