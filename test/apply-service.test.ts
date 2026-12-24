import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { ApplyDraftStore } from "../src/desktop/main/apply/apply-draft-store.js";
import { parseDelivery, parseMail, parseMessage, parseWrite } from "../src/desktop/main/apply/apply-ipc-validation.js";
import { ApplyResumeExports } from "../src/desktop/main/apply/apply-resume-exports.js";
import { ApplyService, type ApplyServiceSources } from "../src/desktop/main/apply/apply-service.js";

const folder = await mkdtemp(join(tmpdir(), "coolto-apply-"));
test.after(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));

const CODEC = {
  encode: (text: string) => Buffer.from(`#${Buffer.from(text).toString("base64")}`),
  decode: (bytes: Uint8Array) => {
    const text = Buffer.from(bytes).toString();
    if (!text.startsWith("#")) throw new Error("not mine");
    return Buffer.from(text.slice(1), "base64").toString();
  },
};
const MESSAGE = { subject: "应聘", body: "您好", by: "user" as const, sources: [], doubts: [] };

function service(over: Partial<ApplyServiceSources> = {}) {
  const opened: string[] = [];
  const drafts = new ApplyDraftStore(join(folder, `${Math.random()}.coolto`), CODEC);
  return {
    opened, drafts,
    service: new ApplyService({
      jd: async (id) => {
        if (id !== "job") throw new Error("岗位不存在");
        return {
          id, title: "产品经理", company: "星河", location: null, sourceUrl: null, requirements: [], createdAt: "2026-12-01T00:00:00.000Z",
          rawText: "简历发送至 hr@example.com，邮件标题：姓名-岗位-到岗时间，截止日期：2027-01-10",
        } as never;
      },
      saveDelivery: async () => undefined, profile: async () => ({ fullName: "林溪" }) as never,
      experiences: async () => ({ items: [], nextCursor: null }) as never,
      resumeText: async () => ({ id: "f", title: "我的简历", text: "" }), drafts,
      model: () => { throw new Error("no model"); }, openMail: async (url) => { opened.push(url); },
      ...over,
    }),
  };
}

test("a job opens with plain texts, and what the user wrote comes back", async () => {
  const { service: apply, drafts } = service();
  const first = await apply.get("job");
  assert.equal(first.templates.email.subject, "林溪-产品经理-[到岗时间]");
  assert.deepEqual([first.emails, first.draft.way], [["hr@example.com"], null]);
  await apply.saveMessage("job", "email", MESSAGE);
  await apply.saveChoice("job", { way: "email", resume: { kind: "file", id: "f" } });
  const again = (await apply.get("job")).draft;
  assert.equal(again.messages.email?.body, "您好");
  assert.deepEqual([again.way, again.resume], ["email", { kind: "file", id: "f" }]);
  await apply.saveMessage("job", "email", null);
  assert.equal((await apply.get("job")).draft.messages.email, undefined);
  await assert.rejects(apply.saveMessage("gone", "chat", MESSAGE), /不存在/u);
  await drafts.keepOnly(new Set());
  assert.equal((await drafts.all()).length, 0);
});

test("a mail goes to nobody but an address of the posting", async () => {
  const { service: apply, opened } = service();
  await assert.rejects(apply.openMail("job", "someone@else.com", "s", "b"), /岗位描述里/u);
  assert.deepEqual(await apply.openMail("job", "HR@example.com", "应聘", "您好"), { withBody: true });
  assert.match(opened[0]!, /^mailto:hr@example\.com\?subject=/u);
  await apply.openMail("job", null, "应聘", "字".repeat(1_000));
  assert.match(opened[1]!, /^mailto:\?subject=[^&]+$/u);
});

test("nothing to write from is said before a model is asked", async () => {
  const { service: apply } = service();
  await assert.rejects(apply.write({ requestId: "r", jdId: "job", way: "chat", resume: { kind: "file", id: "f" } }), /没有可以参考的经历/u);
});

test("without experiences the chosen resume is what is written from, and a stop ends the wait", async () => {
  let asked = "";
  const { service: apply } = service({
    resumeText: async () => ({ id: "f", title: "我的简历", text: "远山科技 产品经理，负责增长实验，注册转化提升 18%，带领三个人的小组完成改版。" }),
    model: () => ({
      model: { maxTokens: 1_000 } as never,
      streamFn: ((_model: unknown, context: { messages: Array<{ content: string }> }, options: { signal: AbortSignal }) => {
        asked = context.messages[0]!.content;
        return { result: () => new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => reject(options.signal.reason));
        }) };
      }) as never,
    }),
  });
  const writing = apply.write({ requestId: "r", jdId: "job", way: "chat", resume: { kind: "file", id: "f" } });
  while (!asked) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match(asked, /远山科技/u);
  apply.cancelWrite("r");
  await assert.rejects(writing, /已停止/u);
});

test("texts that do not open are kept beside the new ones", async () => {
  const path = join(folder, "broken", "drafts.coolto");
  const seed = new ApplyDraftStore(path, CODEC);
  await seed.change("job", (draft) => { draft.way = "chat"; });
  await writeFile(path, "damaged");
  const store = new ApplyDraftStore(path, CODEC);
  assert.equal((await store.get("job")).way, null);
  assert.equal(await readFile(path, "utf8"), "damaged", "looking changes nothing");
  await assert.rejects(store.all(), "a backup must not call them empty");
  await store.change("job", (draft) => { draft.way = "web"; });
  const names = await readdir(join(folder, "broken"));
  assert.ok(names.some((name) => name.endsWith(".unreadable")));
  assert.equal((await new ApplyDraftStore(path, CODEC).get("job")).way, "web");
});

test("texts kept by a later version in another shape are not written over", async () => {
  const path = join(folder, "later", "drafts.coolto");
  await mkdir(join(folder, "later"));
  const later = CODEC.encode(JSON.stringify({ version: 2, drafts: [] }));
  await writeFile(path, later);
  await new ApplyDraftStore(path, CODEC).change("job", (draft) => { draft.way = "web"; });
  const kept = (await readdir(join(folder, "later"))).find((name) => name.endsWith(".unreadable"));
  assert.deepEqual(await readFile(join(folder, "later", kept!)), Buffer.from(later));
});

test("cleared texts do not come back with the next one", async () => {
  const path = join(folder, "cleared", "drafts.coolto");
  const store = new ApplyDraftStore(path, CODEC);
  await store.change("old", (draft) => { draft.way = "chat"; });
  const late = store.change("old", (draft) => { draft.way = "email"; });
  await store.clearAll();
  await late;
  assert.deepEqual(await readdir(join(folder, "cleared")).catch(() => []), []);
  await store.change("new", (draft) => { draft.way = "web"; });
  assert.deepEqual((await new ApplyDraftStore(path, CODEC).all()).map(({ jdId }) => jdId), ["new"]);
});

test("an exported resume never replaces a file of the user, and is not piled up", async () => {
  const target = join(folder, "exports");
  let content = Buffer.from("one");
  let version = "1";
  let printed = 0;
  const shown: string[] = [];
  const exports = new ApplyResumeExports({
    folder: () => target, version: async () => version,
    read: async () => { printed += 1; return { extension: ".pdf", content }; }, showInFolder: (path) => { shown.push(path); },
  });
  const resume = { kind: "library" as const, id: "r" };
  assert.deepEqual(await exports.save("job", resume, "林溪/产品经理"), { filename: "林溪-产品经理.pdf" });
  await exports.save("job", resume, "林溪/产品经理");
  assert.equal(printed, 1);
  content = Buffer.from("two");
  version = "2";
  assert.equal((await exports.save("job", resume, "林溪/产品经理")).filename, "林溪-产品经理.pdf", "the posting asks for this name");
  assert.equal(await readFile(join(target, "林溪-产品经理.pdf"), "utf8"), "two");
  const [older] = (await readdir(target)).filter((name) => name !== "林溪-产品经理.pdf");
  assert.match(older!, /^林溪-产品经理 \(\d{4}-\d{2}-\d{2}\)\.pdf$/u);
  assert.equal(await readFile(join(target, older!), "utf8"), "one", "the older one is kept");
  await exports.show("job");
  assert.equal(shown.length, 1);
  await rm(shown[0]!);
  await assert.rejects(exports.show("job"), /再导出一次/u);
});

test("what the page sends is checked", () => {
  assert.throws(() => parseMessage({ jdId: "job", way: "fax", message: MESSAGE }), /方式无效/u);
  assert.throws(() => parseMessage({ jdId: "job", way: "chat", message: { ...MESSAGE, body: "字".repeat(10_001) } }), /太长/u);
  assert.throws(() => parseMessage({ jdId: "../x", way: "chat", message: null }), /请求无效/u);
  assert.throws(() => parseMail({ jdId: "job", to: null, subject: "", body: "", cc: "a@b.c" }), /请求无效/u);
  assert.throws(() => parseWrite({ requestId: "r", jdId: "job", way: "chat", resume: { kind: "path", id: "C:/x" } }), /选一份简历/u);
  assert.throws(() => parseDelivery({ jdId: "job", delivery: { email: null, mailSubject: null, attachmentName: null, deadline: "2027-02-31" } }), /日期无效/u);
});

// A kept resume file with no personal details gave a mail and a file without the sender's name, unsaid.
test("the panel is told when no name is saved", async () => {
  const { service: named } = service();
  assert.equal((await named.get("job")).unnamed, undefined);
  const { service: apply } = service({ profile: async () => ({ fullName: null }) as never });
  assert.equal((await apply.get("job")).unnamed, true);
});

test("a text that could not be written says so in plain words, and is saved with the next change", async () => {
  const path = join(folder, "blocked.coolto");
  const store = new ApplyDraftStore(path, CODEC);
  await store.get("job");
  await mkdir(join(path, "in the way"), { recursive: true });
  const write = (body: string) => store.change("job", (draft) => { draft.messages.chat = { ...MESSAGE, body, updatedAt: "2026-12-01T00:00:00.000Z" }; });
  await assert.rejects(write("您好"), /^Error: 写的内容没有保存。/u);
  await rm(path, { recursive: true });
  await write("您好，我来应聘");
  assert.equal((await new ApplyDraftStore(path, CODEC).get("job")).messages.chat?.body, "您好，我来应聘");
});
