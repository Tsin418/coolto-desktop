import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildExportAad, canonicalExportJson } from "../src/privacy/export-canonical.js";
import { encryptExportPayload } from "../src/privacy/export-crypto.js";
import { openExportEnvelope, parseExportEnvelope } from "../src/privacy/export-file.js";
import { MATERIAL_BYTES } from "./support/data-restore-material.js";
import {
  closeWorkspaces, exportWorkspace, fillWorkspace, NOW, openWorkspace, PASSPHRASE, PDF, restoreFrom, restoreService,
} from "./support/data-restore-workspace.js";

const folder = await mkdtemp(join(tmpdir(), "coolto-untrusted-"));
test.after(async () => {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  await closeWorkspaces();
});

const old = await openWorkspace();
const saved = await fillWorkspace(old);
const genuine = join(folder, "genuine.json");
await exportWorkspace(old, genuine);
const envelope = parseExportEnvelope(await readFile(genuine, "utf8"));
const body = (await openExportEnvelope(envelope, PASSPHRASE)).toString("utf8");

/** Somebody who knows the format can write any body and encrypt it properly. */
async function forged(change: (content: any) => unknown): Promise<string> {
  const content = JSON.parse(body);
  const changed = change(content);
  const text = typeof changed === "string" ? changed : canonicalExportJson(content);
  const { format, exportId, scope, snapshot, manifest } = envelope;
  const aad = buildExportAad(format, exportId, scope, snapshot, manifest.body, manifest.rootSha256);
  const { payload, ...encryption } = await encryptExportPayload(Buffer.from(text), PASSPHRASE, aad);
  const path = join(folder, `forged-${Math.random().toString(16).slice(2)}.json`);
  await writeFile(path, JSON.stringify({
    ...envelope, payload, encryption: { ...envelope.encryption, ...encryption },
  }));
  return path;
}
const entry = (content: any, kind: string) => content.cloud.entries.find((item: any) => item.kind === kind).value;

test("ids that could leave the data folder and links that are not web pages are refused", async () => {
  const path = await forged((content) => {
    content.local.conversations[0].record.id = "../../../../evil";
    content.local.drafts[0].artifactId = "..\\..\\evil-draft-with-36-characters-aa";
    entry(content, "experience").id = "../experience";
    entry(content, "jd").sourceUrl = "javascript:alert(1)";
    content.cloud.entries.filter((item: any) => item.kind === "application")
      .forEach((item: any) => { item.value.targetUrl = "file:///C:/Windows/System32/calc.exe"; });
  });
  const space = await openWorkspace();
  const counts = await restoreFrom(space, path);
  for (const kind of ["conversation", "draft", "experience"]) {
    assert.deepEqual([counts[kind].added, counts[kind].invalid], [0, 1], kind);
  }
  assert.equal((await space.jds.getJd(saved.jd.id)).sourceUrl, null);
  assert.equal((await space.applications.getApplication(saved.applied.id)).targetUrl, null);
});

test("files are checked by content, and a file name never carries a folder", async () => {
  const pdf = (over: object) => ({
    id: crypto.randomUUID(), title: "简历", originalFilename: "a.pdf", preferred: false,
    contentBase64: PDF.toString("base64"), ...over,
  });
  const unique = (text: string) => Buffer.concat([PDF, Buffer.from(text)]).toString("base64");
  const path = await forged((content) => {
    content.local.deliveryFiles = [
      pdf({ originalFilename: "setup.exe" }),
      pdf({ contentBase64: Buffer.from("MZ not a pdf").toString("base64") }),
      pdf({ contentBase64: "not base64!" }),
      pdf({ originalFilename: "C:\\Windows\\..\\..\\one.pdf", contentBase64: unique("1") }),
      pdf({ contentBase64: unique("2") }), pdf({ contentBase64: unique("3") }), pdf({ contentBase64: unique("4") }),
    ];
    content.local.materials[0].bytesBase64 = Buffer.from("something else").toString("base64");
  });
  const space = await openWorkspace();
  const counts = await restoreFrom(space, path);
  assert.deepEqual(counts.delivery_file, { added: 3, existing: 0, invalid: 3, noRoom: 1 });
  assert.ok((await space.deliveryFiles.list()).every((file: any) => !/[\\/:]/u.test(file.originalFilename)));
  assert.deepEqual([counts.material.added, counts.material.invalid], [0, 1]);
});

test("secrets and owner ids in a file never reach the stores", async () => {
  const path = await forged((content) => {
    entry(content, "experience").ownerId = "somebody-else";
    entry(content, "experience").apiKey = "must-not-arrive";
    content.local.conversations[0].record.ownerId = "somebody-else";
    content.local.conversations[0].record.agentMessages[0].cookies = "must-not-arrive";
    content.local.drafts[0].ownerId = "somebody-else";
  });
  const space = await openWorkspace();
  const counts = await restoreFrom(space, path);
  assert.equal(counts.experience.added + counts.conversation.added + counts.draft.added, 3);
  const stored = JSON.stringify([
    space.syncStore.listEntities("experience"), await space.conversations.loadMessages(saved.conversation.id),
    await space.drafts.list(),
  ]);
  assert.doesNotMatch(stored, /must-not-arrive|somebody-else/u);
});

test("records the app could not open are skipped one by one", async () => {
  const path = await forged((content) => {
    entry(content, "experience").startDate = "January 2023";
    entry(content, "resume").structured = { language: "zh-CN" };
    entry(content, "reminder").remindAt = "someday";
    content.local.conversations[0].record.agentMessages[0].role = "system";
    content.local.drafts[0].workspace.compileResult = null;
    content.cloud.entries.push({ kind: "jd", value: entry(content, "jd") });
  });
  const space = await openWorkspace();
  const counts = await restoreFrom(space, path);
  for (const kind of ["experience", "resume", "reminder", "conversation", "draft"]) {
    assert.deepEqual([counts[kind].added, counts[kind].invalid], [0, 1], kind);
  }
  assert.deepEqual([counts.jd.added, counts.jd.invalid], [1, 1]);
  assert.equal((await space.applications.listApplications()).items.length, 2);
});

test("a body built to break the reader is refused as damaged", async () => {
  const space = await openWorkspace();
  const deep = `${"[".repeat(2_000)}${"]".repeat(2_000)}`;
  for (const [name, text] of [
    ["prototype", body.replace('"cloud":{', '"cloud":{"__proto__":{"polluted":true},')],
    ["nesting", `{"cloud":{"entries":${deep}},"local":{}}`],
    ["not JSON", '{"cloud":{"entries":['],
  ] as const) {
    await assert.rejects(restoreFrom(space, await forged(() => text)), /已损坏或不完整/u, name);
  }
  assert.equal(({} as any).polluted, undefined);
  assert.equal(space.syncStore.listEntities("jd" as never).length, 0);
});

test("a restore that breaks off is completed by the next one", async () => {
  const space = await openWorkspace();
  const save = space.drafts.save.bind(space.drafts);
  space.drafts.save = async () => { throw Object.assign(new Error("disk"), { code: "ENOSPC" }); };
  await assert.rejects(restoreFrom(space, genuine), /没有全部完成。磁盘空间不足。.*再试一次/u);
  assert.equal((await space.experiences.searchExperiences({ limit: 10 })).items.length, 1);
  assert.equal((await space.conversations.list()).length, 0);
  space.drafts.save = save;
  const counts = await restoreFrom(space, genuine);
  assert.deepEqual([counts.experience.added, counts.experience.existing], [0, 1]);
  assert.deepEqual([counts.draft.added, counts.conversation.added], [1, 1]);
  assert.equal((await space.deliveryFiles.list()).length, 1);
  assert.deepEqual(Buffer.from((await space.materials.get(saved.material))!.bytes), MATERIAL_BYTES);
});

test("exports from before conversations carried their record still restore the messages", async () => {
  const path = await forged((content) => {
    delete content.local.conversations[0].record;
    delete content.local.answers; delete content.local.materials; delete content.local.deliveryFiles;
    const draft = content.local.drafts[0];
    delete draft.schemaVersion; delete draft.conversationIds;
  });
  const space = await openWorkspace();
  const counts = await restoreFrom(space, path);
  assert.deepEqual([counts.conversation.added, counts.draft.added, counts.material], [1, 1, undefined]);
  const conversation = await space.conversations.get(saved.conversation.id);
  assert.deepEqual(conversation.messages.map(({ role, content }: any) => [role, content]),
    [["user", "帮我改简历"], ["assistant", "好的，已经改好。"]]);
  assert.equal(conversation.messages[0]!.createdAt, NOW);
});

test("the service refuses a restore while the Agent works, and forgets a cancelled file", async () => {
  const space = await openWorkspace();
  const busy = restoreService(space, genuine, () => { throw new Error("Agent 正在运行"); });
  const waiting = await busy.choose();
  await busy.open(waiting!.restoreId, PASSPHRASE);
  await assert.rejects(busy.apply(waiting!.restoreId), /Agent 正在运行/u);
  const service = restoreService(space, genuine);
  const chosen = await service.choose();
  await assert.rejects(service.apply(chosen!.restoreId), /请先输入导出密码/u);
  await service.open(chosen!.restoreId, PASSPHRASE);
  assert.equal(space.syncStore.listEntities("experience").length, 0, "a preview writes nothing");
  service.cancel(chosen!.restoreId);
  await assert.rejects(service.apply(chosen!.restoreId), /重新选择导出文件/u);
});
