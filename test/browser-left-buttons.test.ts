import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { BrowserLeftButtons } from "../src/desktop/main/browser/browser-left-buttons.js";
import { buildMarkScript, type MarkState } from "../src/desktop/main/browser/browser-left-marks-script.js";
import { miniPage, type MiniElement, type MiniEvent, type MiniNode } from "./support/mini-dom.js";

// A button the assistant does not press stays framed on the page until the user has pressed it. Then the chat goes on.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });

function setup(...buttons: string[]) {
  const page = miniPage(...buttons.map((text, i) => el("button", { type: "button", "data-fill-id": `b${i}` }, text)));
  const contents = Object.assign(new EventEmitter(), { isDestroyed: () => false, isCrashed: () => false, getURL: () => "https://hr.example/apply",
    executeJavaScript: async (script: string) => page.run<unknown>(script) });
  const done: string[] = [];
  const left = new BrowserLeftButtons({ done: (tabId, last) => { done.push(`${tabId}:${last}`); }, looked: () => undefined });
  const button = (i: number): MiniElement => page.document.querySelectorAll("button")[i]!;
  /** `byUser`: the window hears of it first, as it does of every real press. */
  const press = (i: number, { isTrusted = true, byUser = true, types = ["pointerdown", "click"] } = {}) => {
    if (byUser) contents.emit("before-mouse-event", {}, { type: "mouseDown", clickCount: 1 });
    for (const type of types) button(i).dispatchEvent(Object.assign(new (page.document.defaultView.Event)(type), { isTrusted }) as MiniEvent);
  };
  const add = (i: number) => left.add("tab", contents as never, { fillId: `b${i}`, text: buttons[i]!, place: "bottom" });
  return { page, contents, left, done, button, press, add };
}

test("the chat goes on once the user pressed the button, and only once", async () => {
  const { left, done, press, add } = setup("就这份");
  add(0);
  assert.deepEqual(left.first("tab"), { text: "就这份", place: "bottom", count: 1 });
  await left.look("tab");
  assert.deepEqual(done, []);
  press(0);
  await left.look("tab");
  await left.look("tab");
  assert.deepEqual(done, ["tab:就这份"]);
  assert.equal(left.first("tab"), undefined);
});

test("a press of the page's own code does not count", async () => {
  const { left, done, press, add } = setup("就这份");
  add(0);
  await left.look("tab");
  press(0, { isTrusted: false, byUser: false });
  await left.look("tab");
  press(0, { byUser: false });
  await left.look("tab");
  assert.deepEqual(done, [], "also not when it passes for a real one, as the window heard of no press");
  left.stop();
});

test("several buttons are one notice, and trying one of them again adds nothing", async () => {
  const { left, done, press, add } = setup("就这份", "搞定");
  add(0); add(1); add(0);
  assert.equal(left.first("tab")?.count, 2);
  await left.look("tab");
  press(0);
  await left.look("tab");
  assert.deepEqual(done, [], "the other one still waits");
  assert.equal(left.first("tab")?.text, "搞定");
  press(1);
  await left.look("tab");
  assert.deepEqual(done, ["tab:搞定"]);
});

test("a press that opens another page counts, a page that changes by itself does not", async () => {
  const pressed = setup("就这份");
  pressed.add(0);
  await pressed.left.look("tab");
  pressed.press(0, { types: ["pointerdown"] });
  await pressed.left.look("tab");
  pressed.contents.emit("did-navigate");
  assert.deepEqual(pressed.done, ["tab:就这份"]);
  const alone = setup("就这份");
  alone.add(0);
  await alone.left.look("tab");
  alone.contents.emit("did-navigate");
  assert.deepEqual(alone.done, []);
  assert.equal(alone.left.first("tab"), undefined);
});

test("a button the page has drawn anew is found again by its words", () => {
  const page = miniPage(el("button", { type: "button" }, "就这份"), el("button", { type: "button" }, "取消"));
  const [mark] = page.run<MarkState[]>(buildMarkScript([{ id: "gone", text: "就这份" }]));
  assert.equal(mark?.found, true);
  assert.equal(page.document.querySelector("button")!.getAttribute("data-fill-id"), "gone");
  const twice = miniPage(el("button", {}, "就这份"), el("button", {}, "就这份"));
  assert.equal(twice.run<MarkState[]>(buildMarkScript([{ id: "gone", text: "就这份" }]))[0]?.found, false, "but not one of two");
});

test("a notice that is closed takes the frames away and asks for nothing", async () => {
  const { left, done, press, add } = setup("就这份");
  add(0);
  await left.look("tab");
  assert.equal(left.drop("tab"), "就这份");
  press(0);
  await left.look("tab");
  assert.deepEqual(done, []);
});
