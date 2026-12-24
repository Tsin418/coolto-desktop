import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildExportAad, canonicalExportJson } from "../src/privacy/export-canonical.js";
import { encryptExportPayload } from "../src/privacy/export-crypto.js";
import { openExportEnvelope, parseExportEnvelope } from "../src/privacy/export-file.js";
import {
  closeWorkspaces, exportWorkspace, NOW, openWorkspace, PASSPHRASE, restoreFrom,
} from "./support/data-restore-workspace.js";

const folder = await mkdtemp(join(tmpdir(), "coolto-restore-cards-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

const JOB_CARD = {
  proposalId: "proposal-1", approvalRequestId: "approval-1", title: "后端工程师", company: "示例公司",
  targetRole: null, sourceKind: "browser" as const, sourceUrl: "https://jobs.example.com/1",
  requirements: [{ text: "熟悉 Go", category: "technology", importance: "high" as const }],
  status: "saved" as const, createdAt: NOW, jdId: "jd-1",
};
const RESULT = {
  requestId: "approval-2", title: "更新投递状态", outcome: "done" as const, text: "已改为面试中", createdAt: NOW,
  reply: { applicationId: "app-1", notice: "【星河科技】邀请您参加面试" },
};

const old = await openWorkspace();
const chat = await old.conversations.create();
await old.conversations.saveMessages(chat.id, [
  { role: "user", content: [{ type: "text", text: "保存这个岗位" }], timestamp: Date.parse(NOW) },
]);
await old.conversations.addSavedJd(chat.id, JOB_CARD);
await old.conversations.addApprovalResult(chat.id, RESULT);
const file = join(folder, "backup.json");
await exportWorkspace(old, file);

test("a restored conversation still shows its saved jobs and what became of its approvals", async () => {
  const before = await old.conversations.get(chat.id);
  assert.equal(before.jdArtifacts!.length, 1);
  assert.equal(before.approvalResults!.length, 1);
  const fresh = await openWorkspace();
  await restoreFrom(fresh, file);
  const after = await fresh.conversations.get(chat.id);
  assert.deepEqual(after.jdArtifacts, before.jdArtifacts);
  assert.deepEqual(after.approvalResults, before.approvalResults);
});

test("a card nobody could show is left out, and a card cannot bring a link that is no web page", async () => {
  const envelope = parseExportEnvelope(await readFile(file, "utf8"));
  const content = JSON.parse((await openExportEnvelope(envelope, PASSPHRASE)).toString("utf8"));
  const { record } = content.local.conversations[0];
  record.jdArtifacts = [
    { ...JOB_CARD, sourceUrl: "javascript:alert(1)" }, { ...JOB_CARD, requirements: undefined }, null,
  ];
  record.approvalResults = [RESULT, { ...RESULT, outcome: "maybe" }, "text", { ...RESULT, reply: { applicationId: "../x", notice: 1 } }];
  const { exportId, scope, snapshot, manifest } = envelope;
  const aad = buildExportAad("coolto-data-export", exportId, scope, snapshot, manifest.body, manifest.rootSha256);
  const sealed = await encryptExportPayload(Buffer.from(canonicalExportJson(content), "utf8"), PASSPHRASE, aad);
  const { payload, ...encryption } = sealed;
  const changed = join(folder, "changed.json");
  await writeFile(changed, JSON.stringify({
    ...envelope, encryption: { ...envelope.encryption, ...encryption }, payload,
  }));

  const fresh = await openWorkspace();
  const counts = await restoreFrom(fresh, changed);
  assert.deepEqual([counts.conversation!.added, counts.conversation!.invalid], [1, 0]);
  const restored = await fresh.conversations.get(chat.id);
  assert.deepEqual(restored.jdArtifacts!.map(({ title, sourceUrl }: any) => [title, sourceUrl]), [["后端工程师", null]]);
  assert.deepEqual(restored.approvalResults!.map(({ text }: any) => text), ["已改为面试中", "已改为面试中"]);
  assert.deepEqual(restored.approvalResults!.map(({ reply }: any) => reply), [RESULT.reply, undefined]);
});
