import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
const host = { applications: [] as Array<Record<string, unknown>>, titles: [] as string[] };
(globalThis as any).window ??= { coolto: {
  applications: { list: async () => ({ items: host.applications, total: host.applications.length }) },
  conversations: { list: async () => host.titles.map((title, index) => ({ id: String(index), title })) },
} };
// Computed paths: the Node type check does not know the renderer's aliases.
const renderer = "../src/desktop/renderer/src/";
const { useChatRequests } = await import(new URL(`${renderer}app/use-chat-requests.ts`, import.meta.url).href);
const { shownFor } = await import(new URL(`${renderer}chat/request-label.ts`, import.meta.url).href);

/** The names three or more notices end up with, one after another. */
async function nameOf(notice: string): Promise<string | undefined> {
  let sent = "";
  const requests = useChatRequests({
    createChat: async () => true,
    send: async (text: string) => { sent = text; },
    setError: () => undefined,
  });
  assert.equal(await requests.startMailUpdate(notice), true);
  assert.ok(sent.endsWith(notice), "the whole notice still goes to the assistant");
  assert.equal(shownFor(sent)?.text, undefined, "the chat shows the message as sent");
  const title = shownFor(sent)?.title;
  if (title) host.titles.push(title);
  return title;
}

const INVITE = "【星河科技】您好，邀请您 2027-03-16 14:00 参加数据分析师岗位的视频面试。";

test("a chat about a notice is named after the company", async () => {
  Object.assign(host, { applications: [{ id: "a", companyName: "Fernway Health (fictional)", jobTitle: "Product Lead" }], titles: [] });
  assert.equal(await nameOf(INVITE), "星河科技 · 面试通知");
  // The saved application's name is used where the mail itself introduces nobody.
  assert.equal(await nameOf("Hi Maya, we are sorry: unfortunately Fernway Health will not move forward."),
    "Fernway Health (fictional) · 拒信");
  assert.equal(await nameOf("【蓝鲸互动】请在48小时内完成在线测评。"), "蓝鲸互动 · 笔试测评通知");
});

test("two notices of one company get two names", async () => {
  Object.assign(host, { applications: [], titles: [] });
  assert.equal(await nameOf(INVITE), "星河科技 · 面试通知");
  assert.equal(await nameOf(INVITE.replace("14:00", "16:00")), "星河科技 · 面试通知 (2)");
  assert.equal(await nameOf(INVITE.replace("14:00", "17:00")), "星河科技 · 面试通知 (3)");
});

test("a notice that names no company is named as before, from its first words", async () => {
  Object.assign(host, { applications: [], titles: [] });
  assert.equal(await nameOf("您好，邀请您明天下午参加面试。"), undefined);
});

test("asking twice while the chat is being named opens one chat", async () => {
  Object.assign(host, { applications: [], titles: [] });
  let chats = 0;
  const requests = useChatRequests({
    createChat: async () => { chats += 1; return true; },
    send: async () => undefined,
    setError: () => undefined,
  });
  const mail = "您好，邀请您明天下午参加面试。";
  await Promise.all([requests.startMailUpdate(mail), requests.startMailUpdate(mail)]);
  assert.equal(chats, 1);
  await requests.startMailUpdate(mail);
  assert.equal(chats, 2, "a later one is asked as usual");
});
