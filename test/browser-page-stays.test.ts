import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import vm from "node:vm";

import { sendGuardOf } from "../src/desktop/main/browser/browser-send-guard.js";
import { buildArmScript, buildHeldScript, type SendGuardMode } from "../src/desktop/main/browser/browser-send-guard-script.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// After an answer or a look the page stays where it is, whatever its own code would like. The user may go anywhere.

const HERE = "https://hr.example/apply?step=1";

function tab(answers: (script: string) => unknown = () => false) {
  const contents = Object.assign(new EventEmitter(), { isDestroyed: () => false, isCrashed: () => false, getURL: () => HERE, executeJavaScript: async (script: string) => answers(script) });
  const guard = sendGuardOf(contents as never);
  return { contents, guard, leaves: (url: string) => { let isHeld = false; contents.emit("will-navigate", { preventDefault: () => { isHeld = true; } }, url); return isHeld; } };
}

test("the page does not leave after an answer or a look, and says where it wanted to go", async () => {
  for (const mode of ["answer", "look"] as const) {
    const { guard, leaves } = tab();
    await guard.arm(mode);
    assert.equal(leaves("https://hr.example/thanks"), true, mode);
    assert.deepEqual(await guard.takeHeld(), { what: "page", address: "https://hr.example/thanks" });
    assert.equal(await guard.takeHeld(), undefined, "said once");
    assert.equal(guard.holdsBack("https://other.example/"), true, "a new window neither");
    assert.equal((await guard.takeHeld())?.what, "window");
  }
});

test("filling in a field and going on do not hold the page", async () => {
  for (const mode of ["write", "click"] as const) {
    const { guard, leaves } = tab();
    await guard.arm(mode);
    assert.equal(leaves("https://hr.example/apply?step=2"), false, mode);
    assert.equal(leaves("https://hr.example/apply/submit"), true, "but never to an address that submits");
  }
});

test("a link goes where it says and nowhere else", async () => {
  const { guard, leaves } = tab();
  await guard.arm("look", "https://hr.example/jobs/3");
  assert.equal(leaves("https://hr.example/jobs/3?from=list"), false);
  assert.equal(leaves("https://hr.example/thanks"), true);
});

test("a page that fills its next list from its server may load itself again after an answer", async () => {
  const { guard, leaves } = tab();
  await guard.arm("answer");
  assert.equal(leaves(HERE), false);
  await guard.arm("look");
  assert.equal(leaves("https://hr.example/apply?step=2"), true);
});

test("it ends with the press of the user, and with the next page", async () => {
  const { contents, guard, leaves } = tab();
  await guard.arm("look");
  contents.emit("before-mouse-event", {}, { type: "mouseDown" });
  assert.equal(leaves("https://hr.example/thanks"), false);
  const next = tab();
  await next.guard.arm("look");
  next.contents.emit("did-navigate");
  assert.equal(next.leaves("https://hr.example/thanks"), false);
});

test("looking at the page changes nothing it is held to, and does not get in the way of what the user sent", async () => {
  const { contents, guard, leaves } = tab();
  await guard.arm("look");
  await guard.armToRead();
  assert.equal(leaves("https://hr.example/thanks"), true);
  contents.emit("before-mouse-event", {}, { type: "mouseDown" });
  await guard.armToRead();
  assert.equal(leaves("https://hr.example/apply/submit"), false);
  const quiet = tab();
  await quiet.guard.armToRead();
  assert.equal(quiet.leaves("https://hr.example/apply/submit"), true, "a page that submits when it is scrolled");
});

test("no form at all is sent after a look; after an answer a list may still be filled from the server", () => {
  const sends = (mode: SendGuardMode, attrs: Record<string, string>, ...inner: MiniNode[]) => {
    const { document } = miniPage({ tag: "form", attrs, children: inner });
    Object.assign(document, { baseURI: HERE });
    let sent = 0;
    class HTMLFormElement { submit(): void { sent += 1; } }
    const window: Record<string, unknown> = { document, HTMLFormElement, addEventListener: () => undefined };
    const run = (script: string): unknown => vm.runInNewContext(script, { window, document, URL, performance: { now: () => 10_000 } });
    run(buildArmScript(mode));
    HTMLFormElement.prototype.submit.call(document.querySelector("form") as never);
    return { sent, held: run(buildHeldScript()) };
  };
  const search = { action: "/jobs", role: "search" };
  assert.deepEqual(sends("look", search, { tag: "input" }), { sent: 0, held: true });
  assert.deepEqual(sends("answer", search, { tag: "input" }), { sent: 1, held: false });
  assert.deepEqual(sends("look", { method: "post", action: "/profile" }, { tag: "input" }), { sent: 0, held: true });
});
