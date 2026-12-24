import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { mountComposable, settle } from "./support/renderer-mount.js";

const channelModule = "../src/desktop/renderer/src/browser/browser-page-handoff-channel.js";
const handoffModule = "../src/desktop/renderer/src/chat/use-composer-page-handoff.js";
const chatModule = "../src/desktop/renderer/src/chat/fill-chat.js";
const labelModule = "../src/desktop/renderer/src/chat/request-label.js";
const { publishBrowserPageHandoff } = await import(channelModule) as any;
const { useComposerPageHandoff } = await import(handoffModule) as any;
const { openFillChat } = await import(chatModule) as any;
const { takeTicket, chatName } = await import(labelModule) as any;

const job = { company: "蓝湖科技", title: "测试开发工程师" };
const page = (path: string, intent = "fill_form") =>
  ({ title: "投递申请表", url: `https://hr.example/${path}`, intent, job });

function chats() {
  const list = [{ id: "resume", title: "整理简历" }];
  let current = "resume";
  return { list: () => list, currentId: () => current, isEmpty: () => list.find((chat) => chat.id === current)?.title === "新对话",
    open: async (id: string) => { current = id; },
    create: async () => { current = `chat-${list.length}`; list.push({ id: current, title: "新对话" }); },
    name: (id: string, title: string) => { list.find((chat) => chat.id === id)!.title = title; } };
}

test("filling gets a chat of its own, and the same form takes it up again", async () => {
  const held = chats();
  await openFillChat(held, page("apply"));
  const first = held.currentId();
  assert.notEqual(first, "resume", "the form was written into the unrelated chat");
  await held.open("resume");
  await openFillChat(held, { ...page("apply?step=1"), tabId: "tab-1" });
  assert.equal(held.currentId(), first);
  await held.open("resume");
  await openFillChat(held, { ...page("apply/2", "next_page"), tabId: "tab-1" });
  assert.equal(held.currentId(), first, "the next page stays with its form");
});

test("a chat that already has this form's name is taken, also after a restart", async () => {
  const held = chats();
  await held.create();
  held.name("chat-1", chatName({ company: job.company, role: job.title, doing: "填申请表" }));
  await held.open("resume");
  await openFillChat(held, page("other-address"));
  assert.equal(held.currentId(), "chat-1");
});

test("the request is sent in that chat, with the host's ticket beside it", async () => {
  const sent: string[] = [];
  let opened = false;
  const host = mountComposable(() => useComposerPageHandoff({
    draft: () => undefined, blocked: () => false,
    analyze: (text: string) => { assert.equal(opened, true); sent.push(text); },
    openFillChat: async () => { opened = true; return "opened"; },
  }));
  publishBrowserPageHandoff({ sequence: 900, page: { ...page("apply"), ticket: "ticket-9" } });
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(takeTicket(sent[0]!), "ticket-9");
  assert.equal(takeTicket(sent[0]!), undefined);
  assert.ok(!sent[0]!.includes("ticket-9"), "the model never reads the ticket");
  host.unmount();
});

test("two forms at once: the next page of each goes on in its own chat", async () => {
  const held = chats();
  const form = (id: string, intent?: string) => ({ ...page(`jobs/${id}/apply`, intent), tabId: `tab-${id}`,
    job: { jdId: `jd-${id}`, company: "蓝湖科技", title: `岗位 ${id}` } });
  await openFillChat(held, form("7"));
  const first = held.currentId();
  held.name(first, "七");
  await openFillChat(held, form("8"));
  const second = held.currentId();
  held.name(second, "八");
  assert.notEqual(first, second);
  assert.equal(await openFillChat(held, form("7", "next_page")), "opened");
  assert.equal(held.currentId(), first, "page two of the first form went to the chat of the second one");
  assert.equal(await openFillChat(held, { ...form("9", "next_page") }), "unknown");
  assert.equal(held.currentId(), first, "and a form nobody knows opens nothing");
});

test("two saved jobs on one page, or with one name, do not share a chat", async () => {
  const held = chats();
  const named = chatName({ company: job.company, role: job.title, doing: "填申请表" });
  const at = (id: string) => ({ ...page(`form?jobId=${id}`), job: { ...job, jdId: `jd-${id}` } });
  await openFillChat(held, at("11"));
  const first = held.currentId();
  held.name(first, named);
  await openFillChat(held, at("12"));
  assert.notEqual(held.currentId(), first);
  held.name(held.currentId(), named);
  await openFillChat(held, { title: "表", url: "https://hr.example/form2?jobId=1", intent: "fill_form" });
  const plain = held.currentId();
  held.name(plain, "填申请表");
  await openFillChat(held, { title: "表", url: "https://hr.example/form2?jobId=2", intent: "fill_form" });
  assert.notEqual(held.currentId(), plain);
});

test("nothing is written into the open chat when the chat of the form cannot be opened", async () => {
  const held = chats();
  const refused = { ...held, create: async () => false };
  assert.equal(await openFillChat(refused, page("refused")), "failed");
  assert.equal(held.currentId(), "resume");
  // A chat deleted a moment ago is still in the list: the form starts in a new one.
  await openFillChat(held, page("deleted"));
  const gone = held.currentId();
  await held.open("resume");
  const missing = { ...held, open: async (id: string) => { if (id === gone) throw new Error("not found"); await held.open(id); } };
  assert.equal(await openFillChat(missing, page("deleted")), "opened");
  assert.notEqual(held.currentId(), gone);
  assert.notEqual(held.currentId(), "resume");

  const did: string[] = [];
  const host = mountComposable(() => useComposerPageHandoff({
    draft: () => did.push("draft"), blocked: () => false, analyze: () => did.push("send"),
    openFillChat: async () => "failed", notOpened: () => did.push("told"),
  }));
  publishBrowserPageHandoff({ sequence: 901, page: { ...page("apply"), ticket: "ticket-10" } });
  await settle();
  assert.deepEqual(did, ["told"]);
  host.unmount();
});

test("the list of filled fields says that filling goes on only while the answer runs", async () => {
  const card = await readFile("src/desktop/renderer/src/components/FillProgressCard.vue", "utf8");
  assert.match(card, /writing \? \$t\('AI 正在按你的允许填写页面'\) : \$t\('已经停下，下面几项还没核对'\)/u);
  assert.match(card, /writing \? \$t\('中止并进入审核'\) : \$t\('去核对'\)/u);
  assert.match(await readFile("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8"), /<FillProgressCard[^>]*:writing="running"/u);
});
