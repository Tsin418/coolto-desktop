import assert from "node:assert/strict";
import test from "node:test";

import DOMPurify from "dompurify";

import { conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";
import { loadComponent, mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

// The chat window told people to open the settings but had no way there, showed links that did
// nothing, hid the warnings of a card, and could not send a file without a word.
registerSfc(["ApprovalCard", "ChatRunError", "ChatRunTerminal", "Composer", "MarkdownContent"]);
Object.assign((globalThis as any).window, {
  matchMedia: () => ({ matches: true }), addEventListener: () => undefined, removeEventListener: () => undefined,
});
const { onOpenSettings, takeContinuation } = await import(
  new URL("../src/desktop/renderer/src/settings/open-settings.ts", import.meta.url).href);
// It needs a page; what it removes is checked in the running app.
(DOMPurify as any).sanitize = (html: string) => html;
const { api } = installChatApi();
const buttons = (root: FakeNode) => root.byTag("button").map((node) => node.text.trim());
const press = (root: FakeNode, text: string) =>
  root.byTag("button").find((node) => node.text.trim() === text)!.props.onClick();

const NO_KEY = "还没有可用的 API Key。请在「设置 → AI 接口」填入后重试。";

test("a message that sends the user to the AI settings opens them", async () => {
  const opened: string[] = [];
  const stop = onOpenSettings((section: string) => opened.push(section));
  let retried = 0;
  const error = mountSfc(await loadComponent("ChatRunError"), {
    message: NO_KEY, canRetry: true, onRetry: () => { retried += 1; } });
  assert.deepEqual(buttons(error.root), ["打开 AI 设置", "重试"]);
  press(error.root, "打开 AI 设置");
  press(error.root, "重试");
  assert.deepEqual([opened, retried], [["ai"], 1]);

  const other = mountSfc(await loadComponent("ChatRunError"), { message: "网络断开" });
  assert.deepEqual(buttons(other.root), [], "nothing to do here, so no button");
  const stale = mountSfc(await loadComponent("ChatRunError"), {
    message: "这份简历已有改动。点输入框上方的 × 移除引用，再让助手重新生成一份。", canRetry: true });
  assert.deepEqual(buttons(stale.root), [], "the same message would fail the same way");

  const terminal = mountSfc(await loadComponent("ChatRunTerminal"), { terminal: {
    status: "failed", message: NO_KEY, endedAt: "2026-12-22T00:00:00.000Z", completedStages: [], canContinue: true } });
  press(terminal.root, "打开 AI 设置");
  assert.deepEqual(opened, ["ai", "ai"]);
  stop();
});

test("what failed for want of a model goes on by itself once one is connected", async () => {
  let retried = 0;
  const error = mountSfc(await loadComponent("ChatRunError"), {
    message: NO_KEY, canRetry: true, onRetry: () => { retried += 1; } });
  press(error.root, "打开 AI 设置");
  assert.equal(retried, 0);
  takeContinuation()();
  assert.equal(retried, 1);
  assert.equal(takeContinuation(), undefined, "once");

  const went: string[] = [];
  for (const [canContinue, way] of [[true, "continue"], [false, "restart"]] as const) {
    const terminal = mountSfc(await loadComponent("ChatRunTerminal"), {
      terminal: { status: "failed", message: NO_KEY, endedAt: "2026-12-22T00:00:00.000Z", completedStages: [], canContinue },
      onContinue: () => went.push("continue"), onRestart: () => went.push("restart") });
    press(terminal.root, "打开 AI 设置");
    takeContinuation()();
    assert.equal(went.at(-1), way);
  }
});

test("a link in an answer opens in the system browser, and says so when it cannot", async () => {
  const asked: string[] = [];
  Object.assign(api, { shell: { openExternal: async (url: string) => {
    asked.push(url);
    if (url.startsWith("http:")) throw new Error("Error invoking remote method 'shell:open-external': Error: 打不开");
  } } });
  const { root } = mountSfc(await loadComponent("MarkdownContent"), { content: "[文档](https://example.com/a)" });
  const box = root.byClass("markdown-content")[0]!;
  assert.match(box.props.innerHTML, /href="https:\/\/example\.com\/a"/u);
  let prevented = 0;
  const click = (href: string | undefined) => box.props.onClick({ preventDefault: () => { prevented += 1; },
    target: { closest: () => href && { getAttribute: () => href } } });
  await click(undefined);
  assert.deepEqual([asked, prevented], [[], 0], "a click on plain text is left alone");
  await click("https://example.com/a");
  await click("http://example.com/b");
  await settle();
  assert.deepEqual([asked, prevented], [["https://example.com/a", "http://example.com/b"], 2]);
  assert.equal(root.find((node) => node.props.role === "alert")[0]?.text, "打不开");
});

test("a picture in an answer becomes its description: nothing is loaded from an address the text chose", async () => {
  const { root } = mountSfc(await loadComponent("MarkdownContent"), { content: [
    "![岗位 <b>图</b>](//files.example/share/name-13800000000.png)", "[![标志](file://files.example/a.png)](https://example.com/a)",
    "![](https://example.com/a.png)", "![x][ref]", "", "[ref]: //files.example/share/b.png"].join("\n") });
  const html: string = root.byClass("markdown-content")[0]!.props.innerHTML;
  // The window is a local page: Windows would open a network share for such a picture and sign in to it.
  assert.doesNotMatch(html, /<img|\bsrc=/u);
  assert.match(html, /岗位 &lt;b&gt;图&lt;\/b&gt;/u);
});

test("an approval card shows its warnings above the buttons", async () => {
  const warnings = ["AI 不会点击提交/发送按钮；最终提交请你手动完成。", "写权限仅作用于当前标签页与当前网站，切换网站将自动失效。"];
  const card = async (preview: object) => mountSfc(await loadComponent("ApprovalCard"), { request: {
    id: "a", actionType: "browser.write_access", risk: "high", title: "允许填写", description: "", status: "pending",
    preview: { summary: [], ...preview } } }).root;
  const root = await card({ warnings });
  assert.deepEqual(root.byClass("approval-notes")[0]!.byTag("li").map((node) => node.text.trim()), warnings);
  assert.ok(root.text.indexOf(warnings[1]!) < root.text.lastIndexOf("允许填写"));
  assert.deepEqual((await card({})).byClass("approval-notes"), []);
});

async function composer(props: Record<string, unknown> = {}) {
  const sent: string[] = [];
  const { root } = mountSfc(await loadComponent("Composer"), { onSend: (text: string) => sent.push(text), ...props });
  await settle();
  const area = root.byTag("textarea")[0]!;
  const enter = (over: object = {}) => area.props.onKeydown({
    key: "Enter", shiftKey: false, isComposing: false, keyCode: 13, preventDefault: () => undefined, ...over });
  const type = async (value: string) => { area.props["onUpdate:modelValue"](value); await settle(); };
  const button = () => root.find((node) => node.props["data-testid"] === "chat-send")[0]
    ?? root.byClass("send-button")[0]!;
  return { sent, enter, type, button };
}

test("a file can be sent without a word; an empty message cannot", async () => {
  const attachment = { fileId: "f", filename: "简历.pdf", sizeBytes: 1, status: "ready" };
  const withFile = await composer({ attachment });
  assert.equal(withFile.button().props.disabled, false);
  withFile.enter();
  assert.equal(withFile.sent.length, 1);
  assert.match(withFile.sent[0]!, /附件.*经历.*岗位/u);
  await withFile.type("只看第二页");
  withFile.enter();
  assert.equal(withFile.sent[1], "只看第二页");

  const empty = await composer();
  assert.equal(empty.button().props.disabled, true);
  empty.enter();
  assert.deepEqual(empty.sent, []);
});

test("Enter that belongs to the input method does not send", async () => {
  const { sent, enter, type } = await composer();
  await type("ni hao");
  enter({ isComposing: true });
  // Windows: the key that ends a composition arrives after it, with the code of the input method.
  enter({ keyCode: 229 });
  enter({ shiftKey: true });
  assert.deepEqual(sent, []);
  enter();
  assert.deepEqual(sent, ["ni hao"]);
});

test("retry sends the unanswered message again with what it referred to, and adds no second one", async () => {
  installChatApi();
  const { chat, unmount } = await mountChatSession() as { chat: any; unmount(): void };
  await chat.selectConversation("A");
  const inputs: any[] = [];
  const api = (globalThis as any).window.coolto;
  api.conversations.get = async () => conversation("A", [message("user", 1, "改这一段")]);
  api.agent.prompt = async (input: any) => { inputs.push(input); throw new Error("断线"); };
  const reference = { artifactId: "r1", title: "简历", scope: "document" };
  await chat.send("改这一段", reference);
  assert.equal(chat.runError.value, "断线");

  api.agent.prompt = async (input: any) => {
    inputs.push(input);
    assert.deepEqual(chat.current.value.messages.map((item: any) => item.content), ["改这一段"]);
    return conversation("A", [message("user", 1, "改这一段"), message("assistant", 2, "好了")]);
  };
  await chat.retry();
  assert.equal(chat.runError.value, undefined);
  assert.deepEqual([inputs[0].retry, inputs[1].retry, inputs[1].text], [undefined, true, "改这一段"]);
  assert.deepEqual(inputs[1].resumeReference, inputs[0].resumeReference);
  assert.ok(inputs[1].resumeReference);

  await chat.retry();
  assert.equal(inputs.length, 2, "an answered message is not asked again");
  unmount();
});

test("a count on an approval card is worded in the interface language; user data never is", async () => {
  const { approvalFieldValue } = await import(
    new URL("../src/desktop/renderer/src/app/approval-field-value.ts", import.meta.url).href);
  const { appLocale } = await import(
    new URL("../src/desktop/renderer/src/i18n/locale.ts", import.meta.url).href);
  const before = appLocale.value;
  try {
    appLocale.value = "en-US";
    assert.equal(approvalFieldValue({ label: "要求数量", value: "2 条" }), "2");
    assert.equal(approvalFieldValue({ label: "待更新经历", value: "11 条" }), "11");
    assert.equal(approvalFieldValue({ label: "岗位", value: "2 条" }), "2 条");
    appLocale.value = "zh-CN";
    assert.equal(approvalFieldValue({ label: "要求数量", value: "2 条" }), "2 条");
  } finally {
    appLocale.value = before;
  }
});
