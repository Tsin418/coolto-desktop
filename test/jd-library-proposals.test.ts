import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import type { JdFormInput } from "../src/jd/library-types.js";
import { jdRequirementsHash } from "../src/match/report-freshness.js";
import type { LocalSyncStore as Store } from "../src/desktop/main/sync/local-sync-store.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-jd-proposals-"));
(globalThis as Record<string, unknown>).__jdProposalElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__jdProposalElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { JdSyncStore } = await import("../src/desktop/main/jd-library/jd-sync-store.js");
const { jdFormInput } = await import("../src/desktop/main/jd-library/jd-change-mapping.js");
const { parseJdForm, parseJdStatus } = await import("../src/desktop/main/jd-library/jd-ipc-validation.js");
const opened: Store[] = [];
// Windows refuses to delete a database that is still open.
after(async () => {
  for (const store of opened) store.close();
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

const form: JdFormInput = {
  title: "后端开发工程师", rawText: "任职要求：\n熟悉 Go\n熟悉 MySQL\n有高并发经验优先",
  company: "蓝鲸科技", location: "深圳", sourceUrl: "jobs.example.test/42",
  required: ["熟悉 Go", "熟悉 MySQL"], preferred: ["有高并发经验优先"],
};

async function setup() {
  const store: Store = await LocalSyncStore.open("local://desktop", `user-${Math.random().toString(16).slice(2)}`);
  opened.push(store);
  let writes = 0;
  const jds = new JdSyncStore(store, () => { writes += 1; });
  const add = async (input: JdFormInput = form) =>
    (await jds.proposals.execute((await jds.proposals.prepareCreate(input)).id)).jdId;
  const link = (entityType: "resume" | "application", jdId: string) => store.enqueue({
    operationId: crypto.randomUUID(), entityType, entityId: crypto.randomUUID(),
    action: "create", expectedVersion: null, payload: { jdId, title: "x" },
  });
  return { store, jds, add, link, writes: () => writes };
}

test("duties of a job added or edited by hand are saved as duties", async () => {
  const { jds, add } = await setup();
  const rawText = "岗位职责：\n- 设计订单系统\n- 处理故障\n任职要求：\n- 熟悉 Go";
  const id = await add({ ...form, rawText, required: ["设计订单系统", "熟悉 Go"], preferred: [] });
  const categories = async () => (await jds.getJd(id)).requirements.map((item) => [item.text, item.v2Category]);
  assert.deepEqual(await categories(), [["设计订单系统", "responsibility"], ["熟悉 Go", null]]);
  jds.updateJd(id, { ...form, rawText, required: ["设计订单系统", "处理故障", "熟悉 Go"], preferred: [] }, crypto.randomUUID());
  assert.deepEqual(await categories(), [["设计订单系统", "responsibility"], ["处理故障", "responsibility"], ["熟悉 Go", null]]);
});

test("a job is added by hand with only a title and its text, and nothing is written before the confirmation", async () => {
  const { jds, writes } = await setup();
  const proposal = await jds.proposals.prepareCreate({
    title: " 前端 ", rawText: "招前端，15k", company: " ", location: null, sourceUrl: "", required: [], preferred: [],
  });
  assert.equal(writes(), 0);
  assert.deepEqual((await jds.listJds()).items, []);
  const { jdId } = await jds.proposals.execute(proposal.id);
  const jd = await jds.getJd(jdId);
  assert.deepEqual([jd.title, jd.company, jd.location, jd.sourceUrl, jd.sourceKind, jd.requirements.length],
    ["前端", null, null, null, "manual", 0]);
  await assert.rejects(jds.proposals.execute(proposal.id), /确认内容已失效/u);
});

test("all fields are kept, a link gets its scheme, and what is missing is named", async () => {
  const { jds, add } = await setup();
  const jd = await jds.getJd(await add());
  assert.deepEqual([jd.company, jd.location, jd.sourceUrl], ["蓝鲸科技", "深圳", "https://jobs.example.test/42"]);
  assert.deepEqual(jd.requirements.map((item) => [item.text, item.v2Importance]),
    [["熟悉 Go", "must_have"], ["熟悉 MySQL", "must_have"], ["有高并发经验优先", "preferred"]]);
  await assert.rejects(jds.proposals.prepareCreate({ ...form, title: " " }), /请填写岗位名称/u);
  await assert.rejects(jds.proposals.prepareCreate({ ...form, rawText: "" }), /请粘贴岗位描述/u);
  await assert.rejects(jds.proposals.prepareCreate({ ...form, sourceUrl: "ftp://x.test/a" }), /岗位链接只能以 http:\/\/ 或 https:\/\/ 开头/u);
  await assert.rejects(jds.proposals.prepareCreate({ ...form, rawText: "长".repeat(50_001) }), /50000/u);
});

test("renaming a job leaves its evidence as it was; changing a line renews only that line", async () => {
  const { jds, add } = await setup();
  const before = await jds.getJd(await add());
  const renamed = await jds.proposals.prepareUpdate(before.id, { ...jdFormInput(before), title: "Go 工程师", location: "广州" });
  await jds.proposals.execute(renamed.id);
  const after = await jds.getJd(before.id);
  assert.deepEqual([after.title, after.location, after.company], ["Go 工程师", "广州", "蓝鲸科技"]);
  assert.equal(after.jdHash, before.jdHash);
  assert.equal(jdRequirementsHash(after.requirements), jdRequirementsHash(before.requirements));

  const reworded = await jds.proposals.prepareUpdate(before.id, { ...jdFormInput(after), required: ["精通 Go", "熟悉 MySQL"] });
  await jds.proposals.execute(reworded.id);
  assert.notEqual(jdRequirementsHash((await jds.getJd(before.id)).requirements), jdRequirementsHash(before.requirements));
  const ids = (await jds.getJd(before.id)).requirements.map((item) => item.id);
  const old = before.requirements.map((item) => item.id);
  assert.notEqual(ids[0], old[0]);
  assert.deepEqual(ids.slice(1), old.slice(1));
  await assert.rejects(jds.proposals.prepareUpdate(before.id, jdFormInput(await jds.getJd(before.id))), /没有需要保存的修改/u);
});

test("requirements the Agent saved keep category, order and keywords through an edit", async () => {
  const { jds } = await setup();
  const jd = await jds.createJd({
    title: "A", rawText: "原文", requirements: [
      { text: "Kubernetes 加分", category: "skill", importance: "low", keywords: ["k8s"], v2Importance: "optional", v2Category: "technology" },
      { text: "本科\n及以上", category: "education", importance: "high", keywords: [], v2Importance: "must_have", v2Category: "qualification" },
    ],
  });
  const change = await jds.proposals.prepareUpdate(jd.id, { ...jdFormInput(jd), company: "新公司" });
  await jds.proposals.execute(change.id);
  const after = await jds.getJd(jd.id);
  assert.deepEqual(after.requirements, jd.requirements);
  assert.equal(after.company, "新公司");
});

test("a confirmation prepared before another change is refused", async () => {
  const { jds, add } = await setup();
  const id = await add();
  const stale = await jds.proposals.prepareUpdate(id, { ...form, title: "旧确认" });
  await jds.proposals.execute((await jds.proposals.prepareUpdate(id, { ...form, title: "新标题" })).id);
  await assert.rejects(jds.proposals.execute(stale.id), /岗位已变化/u);
  assert.equal((await jds.getJd(id)).title, "新标题");
});

test("an archived job is not offered to the Agent, stays readable, and comes back", async () => {
  const { jds, add } = await setup();
  const id = await add();
  await jds.proposals.execute((await jds.proposals.prepareStatus(id, true)).id);
  assert.equal((await jds.listJds()).items.length, 0);
  assert.equal((await jds.listJds({ includeArchived: true })).items[0]?.status, "archived");
  assert.equal((await jds.getJd(id)).status, "archived");
  await assert.rejects(jds.proposals.prepareStatus(id, true), /已经归档/u);
  await jds.proposals.execute((await jds.proposals.prepareStatus(id, false)).id);
  assert.equal((await jds.listJds()).items.length, 1);
});

test("a job with applications can be archived but not deleted, also when one is added meanwhile", async () => {
  const { jds, add, link } = await setup();
  const id = await add();
  link("resume", id);
  const proposal = await jds.proposals.prepareDelete(id);
  assert.deepEqual(proposal.links, { resumes: 1, applications: 0 });
  link("application", id);
  await assert.rejects(jds.proposals.execute(proposal.id), /已有投递记录，不能删除/u);
  await assert.rejects(jds.proposals.prepareDelete(id), /可以改为归档/u);
  assert.equal((await jds.getJd(id)).title, form.title);
});

test("a deleted job is gone from every list", async () => {
  const { jds, add } = await setup();
  const id = await add();
  await jds.proposals.execute((await jds.proposals.prepareDelete(id)).id);
  assert.equal((await jds.listJds({ includeArchived: true })).items.length, 0);
  await assert.rejects(jds.getJd(id), /不存在/u);
  assert.equal((await jds.proposals.prepareCreate(form)).duplicate, null);
});

test("adding the same job again is pointed out, an archived one included, and still possible", async () => {
  const { jds, add } = await setup();
  const id = await add();
  await jds.proposals.execute((await jds.proposals.prepareStatus(id, true)).id);
  const again = await jds.proposals.prepareCreate(form);
  assert.deepEqual(again.duplicate, { jdId: id, title: form.title, company: "蓝鲸科技", reason: "same_text", page: "same" });
  const second = await jds.proposals.execute(again.id);
  assert.notEqual(second.jdId, id);
});

test("the renderer's input is checked before it reaches the store", () => {
  assert.throws(() => parseJdForm({ ...form, status: "deleted" }), /未知字段/u);
  assert.throws(() => parseJdForm({ ...form, required: "x" }), /required 无效/u);
  assert.throws(() => parseJdStatus({ jdId: "a", archived: "yes" }), /布尔/u);
  assert.deepEqual(parseJdForm(form), form);
});

test("a job taken from a page in the browser is not called typed by hand", async () => {
  const { jds, add } = await setup();
  const typed = await add();
  const taken = (await jds.proposals.execute((await jds.proposals.prepareCreate({
    ...form, title: "测试开发工程师", rawText: "任职要求：\n熟悉 Python", sourceUrl: "jobs.example.test/43",
    required: ["熟悉 Python"], preferred: [],
  }, "browser")).id)).jdId;
  assert.deepEqual([(await jds.getJd(typed)).sourceKind, (await jds.getJd(taken)).sourceKind], ["manual", "browser"]);
});
