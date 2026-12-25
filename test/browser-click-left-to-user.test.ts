import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import "./support/browser-electron-stub.js";
import type { LeftButton } from "../src/desktop/main/browser/browser-page-operator-ports.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { createBrowserClickElementTool } = await import("../src/tools/browser/browser-click-element.js");

// What the assistant is told when it does not press a button, and when the page wanted more than the button says.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });

function setup(text: string, marks: boolean, onPress: (contents: EventEmitter) => void = () => undefined, origin = "https://hr.example") {
  const pressed: string[] = [];
  const page = miniPage({ ...el("button", { type: "button", "data-fill-id": "b" }, text), on: { click: () => { pressed.push(text); onPress(contents); } } });
  const contents = Object.assign(new EventEmitter(), { isDestroyed: () => false, isCrashed: () => false, getURL: () => `${origin}/apply`,
    executeJavaScript: async (script: string) => page.run<unknown>(script) });
  const left: LeftButton[] = [];
  const operator = new BrowserPageOperatorImpl(new BrowserWriteAccessGate(), { resolve: () => ({ tabId: "t", origin, webContents: contents }) as never },
    { start: async () => undefined }, { onGranted() {}, onRevoked() {}, onLeftToUser: (_context, button) => { left.push(button); return marks; } }, { pick: async () => [] });
  operator.grantWriteAccess("approved");
  const click = async () => (await createBrowserClickElementTool(operator).execute("call", { fillId: "b" } as never)).content.map((part) => (part as { text: string }).text).join("");
  return { click, pressed, left };
}

test("an unknown button is not pressed: its words, the reason and the way on are told", async () => {
  const { click, pressed, left } = setup("就这份", true);
  await assert.rejects(click(), (error: Error) => {
    for (const part of [/^left_to_user/u, /「就这份」/u, /认不出/u, /网页上已经把它标了出来/u, /自动让你从现在的进度接着做/u, /不要重试/u]) assert.match(error.message, part);
    return true;
  });
  assert.deepEqual(pressed, []);
  assert.equal(left[0]?.text, "就这份");
  await assert.rejects(setup("就这份", false).click(), /让用户自己在网页上点它，点完回来说一声/u);
});

test("a known one is pressed and nothing is left to the user", async () => {
  const { click, pressed, left } = setup("展开更多", true);
  assert.equal(await click(), "已点击元素 b。");
  assert.deepEqual([pressed, left], [["展开更多"], []]);
});

test("a page that wants to leave after a harmless press is held, and the button becomes the user's", async () => {
  let held = false;
  const { click, left } = setup("展开更多", true, (contents) => { contents.emit("will-navigate", { preventDefault: () => { held = true; } }, "https://hr.example/elsewhere"); });
  const said = await click();
  assert.equal(held, true);
  assert.match(said, /离开这一页去别的地址（https:\/\/hr\.example\/elsewhere，页面数据），已经拦下/u);
  assert.equal(left.length, 1);
});

test("mail sites keep their own list", async () => {
  const { click, pressed } = setup("收件箱", true, undefined, "https://mail.qq.com");
  await click();
  assert.deepEqual(pressed, ["收件箱"]);
});
