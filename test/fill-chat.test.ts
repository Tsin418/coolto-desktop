import assert from "node:assert/strict";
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
  return { list: () => list, currentId: () => current,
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
  await openFillChat(held, page("apply?step=1"));
  assert.equal(held.currentId(), first);
  await held.open("resume");
  await openFillChat(held, page("apply/2", "next_page"));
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
    openFillChat: async () => { opened = true; },
  }));
  publishBrowserPageHandoff({ sequence: 900, page: { ...page("apply"), ticket: "ticket-9" } });
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(takeTicket(sent[0]!), "ticket-9");
  assert.equal(takeTicket(sent[0]!), undefined);
  assert.ok(!sent[0]!.includes("ticket-9"), "the model never reads the ticket");
  host.unmount();
});
