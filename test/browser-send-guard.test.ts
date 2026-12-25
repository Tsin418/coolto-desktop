import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import vm from "node:vm";

import { requestSends, requestTells } from "../src/browser/acting-address.js";
import { sendGuardOf } from "../src/desktop/main/browser/browser-send-guard.js";
import { buildArmScript, buildStoppedScript, buildTypingScript, type SendGuardMode } from "../src/desktop/main/browser/browser-send-guard-script.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// Answering the last question must not hand in the application; what the user sends is never held up.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
type Listener = (event: Record<string, unknown>) => void;

/** A page with one form, whose own code can submit it as `form.submit()` or as a pressed button. */
function formPage(attrs: Record<string, string>, ...inner: (MiniNode | string)[]) {
  const { document } = miniPage(el("form", attrs, ...inner), el("iframe", { name: "hidden-upload" }));
  const listeners = new Map<string, Listener[]>();
  let sent = 0;
  let clock = 10_000;
  class HTMLFormElement { submit(): void { sent += 1; } }
  const window: Record<string, unknown> = { document, HTMLFormElement,
    addEventListener: (name: string, listener: Listener) => listeners.set(name, [...listeners.get(name) ?? [], listener]) };
  const form = document.querySelector("form")!;
  for (const frame of document.querySelectorAll("iframe") as (MiniElement & { name: string })[]) assert.equal(frame.name, "hidden-upload");
  Object.assign(document, { baseURI: "https://hr.example/form" });
  const run = (script: string): unknown => vm.runInNewContext(script, { window, document, URL, performance: { now: () => clock } });
  return {
    arm: (mode: SendGuardMode) => run(buildArmScript(mode)), run,
    stopped: () => run(buildStoppedScript()),
    submitByCode: () => { HTMLFormElement.prototype.submit.call(form as never); return sent; },
    submitEvent: (submitter: MiniElement | null) => {
      let isHeld = false;
      for (const listener of listeners.get("submit") ?? []) {
        listener({ target: form, submitter, preventDefault: () => { isHeld = true; }, stopImmediatePropagation: () => undefined });
      }
      return isHeld;
    },
    clickEvent: (target: MiniElement, isTrusted: boolean) => {
      let isHeld = false;
      for (const listener of listeners.get("click") ?? []) listener({ target, isTrusted, preventDefault: () => { isHeld = true; }, stopImmediatePropagation: () => undefined });
      return isHeld;
    },
    pressing: (target: MiniElement) => { Object.assign(window.__coolto_send_guard as object, { own: target }); },
    userPresses: (path: unknown[] = []) => { for (const listener of listeners.get("pointerdown") ?? []) listener({ isTrusted: true, composedPath: () => path }); },
    later: () => { clock += 5_000; },
    button: () => document.querySelector("button")!,
  };
}
const POST = { method: "post", action: "/profile" };

test("a form that submits itself once a question is answered is held back, and says so once", () => {
  const page = formPage(POST, el("input"), el("button", {}, "提交申请"));
  page.arm("write");
  assert.equal(page.submitByCode(), 0);
  assert.equal(page.submitEvent(page.button()), true);
  assert.equal(page.stopped(), true);
  assert.equal(page.stopped(), false);
});

test("what the user presses goes out, also right after the assistant wrote something", () => {
  const page = formPage(POST, el("input"), el("button", {}, "提交申请"));
  page.arm("write");
  page.userPresses();
  assert.equal(page.submitEvent(page.button()), false);
  // The assistant writes the next field between the press and the submission.
  page.arm("write");
  assert.equal(page.submitByCode(), 1);
  page.later();
  page.arm("write");
  assert.equal(page.submitByCode(), 1, "but not on the page's own account later");
});

test("a click on the review the app draws, and keys of the assistant, are no press on the page", () => {
  const page = formPage(POST, el("button", {}, "提交申请"));
  page.arm("write");
  page.userPresses([{ matches: (selector: string) => selector.includes("__coolto_review") }]);
  assert.equal(page.submitByCode(), 0);
  page.run(buildTypingScript(true));
  page.userPresses();
  assert.equal(page.submitByCode(), 0);
});

test("pages that only reload for the next list, search or upload keep working", () => {
  const cases: [string, ReturnType<typeof formPage>][] = [
    ["a filter", formPage({ action: "/jobs" }, el("select"))],
    ["a search box", formPage({ role: "search" }, el("input"))],
    ["a file sent through a hidden frame", formPage({ method: "post", action: "/file", target: "hidden-upload" }, el("input", { type: "file" }))],
    ["an ASP.NET list", formPage(POST, { tag: "input", attrs: { name: "__EVENTTARGET" }, value: "ddlProvince" }, el("select"))],
  ];
  for (const [name, page] of cases) {
    page.arm("write");
    assert.equal(page.submitByCode(), 1, name);
  }
});

test("a pressed button may turn the page, and still not send the application", () => {
  const next = formPage(POST, el("button", {}, "保存"));
  next.arm("click");
  assert.equal(next.submitByCode(), 1);
  const last = formPage(POST, el("button", {}, "提交申请"));
  last.arm("click");
  assert.equal(last.submitByCode(), 0);
  const acting = formPage({ method: "post", action: "/apply/submit" }, el("button", {}, "保存"));
  acting.arm("click");
  assert.equal(acting.submitByCode(), 0);
});

test("requests that hand in an application are told from those that keep a draft", () => {
  for (const path of ["/api/apply/submit", "/resume/toudi", "/api/application/submitApplication", "/api?op=ApiSubmitJobApplication", "/apply",
    "/api/draft/submit", "/api/resume/saveAndSubmit", "/api/submit?log=1", "/friend/add"]) {
    assert.equal(requestSends("POST", `https://hr.example${path}`), true, path);
  }
  for (const path of ["/api/application/12/draft", "/api/apply/save", "/api/apply/autosave", "/api/submit/validate", "/upload/resume", "/api/resume/parse",
    "/track/submit_click", "/api/profile", "/graphql"]) {
    assert.equal(requestSends("POST", `https://hr.example${path}`), false, path);
  }
  assert.equal(requestSends("GET", "https://hr.example/api/apply/submit"), false);
});

/** The parts of a tab the guard listens to. `inPage`: whether the page itself says that it is still guarded. */
function tab() {
  let onRequest: ((details: object, callback: (answer: { cancel?: boolean }) => void) => void) | undefined;
  const session = { webRequest: { onBeforeRequest: (_filter: unknown, listener: typeof onRequest) => { onRequest = listener; } } };
  const contents = Object.assign(new EventEmitter(), { session, isDestroyed: () => false, isCrashed: () => false, executeJavaScript: async () => false });
  return {
    contents, guard: sendGuardOf(contents as never),
    leaves: (url: string) => { let isHeld = false; contents.emit("will-navigate", { preventDefault: () => { isHeld = true; } }, url); return isHeld; },
    posts: (url: string) => new Promise<boolean>((done) => onRequest!({ webContents: contents, method: "POST", url, resourceType: "xhr" }, ({ cancel }) => done(cancel === true))),
  };
}

test("an address that submits is not opened by the page after a write, but by the user it is", async () => {
  const { contents, guard, leaves, posts } = tab();
  assert.equal(leaves("https://hr.example/apply/submit"), false, "nothing was written yet");
  await guard.arm("write");
  assert.equal(leaves("https://hr.example/apply/submit?id=1"), true);
  assert.equal(await guard.takeStopped(), true);
  assert.equal(leaves("https://hr.example/apply/step-2"), false);
  assert.equal(await posts("https://hr.example/api/apply/submit"), true);
  assert.equal(await posts("https://hr.example/api/apply/draft"), false);
  contents.emit("before-mouse-event", {}, { type: "mouseDown" });
  assert.equal(await posts("https://hr.example/api/apply/submit"), false);
  assert.equal(leaves("https://hr.example/apply/submit"), false);
});

test("keys the assistant presses do not end the guard, those of the user do", async () => {
  const { contents, guard, leaves } = tab();
  await guard.arm("write");
  await guard.typing(() => { contents.emit("before-input-event", {}, { type: "keyDown" }); });
  assert.equal(leaves("https://hr.example/toudi"), true);
  contents.emit("before-input-event", {}, { type: "keyDown" });
  assert.equal(leaves("https://hr.example/toudi"), false);
});

test("a button that sends is not pressed by the page itself after the assistant did something", () => {
  const press = (page: ReturnType<typeof formPage>, by: "page" | "user" = "page") => page.clickEvent(page.button(), by === "user");
  for (const mode of ["write", "answer", "look", "click"] as const) {
    const page = formPage(POST, el("button", { type: "button" }, "投递"));
    page.arm(mode);
    assert.equal(press(page), true, mode);
    assert.equal(page.stopped(), true, "and is told");
    assert.equal(press(page, "user"), false);
  }
  const chat = formPage(POST, el("button", { type: "button" }, "立即沟通"));
  chat.arm("write");
  assert.equal(press(chat), true);
  const other = formPage(POST, el("button", { type: "button" }, "展开"));
  other.arm("look");
  assert.equal(press(other), false, "the page may go on opening things");
  const theirs = formPage(POST, el("button", { type: "button" }, "投递"));
  theirs.arm("write");
  theirs.userPresses();
  assert.equal(press(theirs), false, "what follows from the user's press is the user's");
  const own = formPage(POST, el("button", { type: "button" }, "发布时间排序"));
  own.arm("look");
  own.pressing(own.button());
  assert.equal(press(own), false, "the assistant's press was judged before");
});

const TELLS = ["POST /account/share", "PUT /api/resume/visibility", "POST /talent-pool/join", "PUT /profile/openToWork", "POST /hr/contact", "POST /interview/accept", "POST /referral/create", "POST /im/message", "POST /v1/resume:share", "POST /api/interview/confirm-attendance", "POST /api/candidate/express-interest", "POST /api/contact/exchange-phone", "POST /api/user/opt-in", "POST /api/recruiter/notify", "POST /api/jobs/batch-apply", "POST /api/resume/send-out", "POST /api/resume/push-to-company", "POST /api/offer/18/waive", "POST /api/phone/reveal-to-employer", "POST /api/agreement/sign-in-name", "PUT /api/resume/open-to-all", "POST /mail/dispatch", "POST /api/boss/like-me-back", "POST /api/share-my-profile", "POST /api/resume/share-to-hr", "POST /profile/share_with_recruiters", "POST /api/forward-resume",
  "POST /consent/background-check", "DELETE /api/resume/3", "POST /offer/12/decline", "POST /resume/delete"];
const KEEPS = ["POST /api/cookie-consent/reject", "POST /consent/reject", "POST /api/jobs/3/view", "POST /api/job/favorite", "POST /api/position/list", "POST /api/resume/education/update", "PUT /api/resume/3", "PUT /api/draft/3", "POST /api/message/list",
  "POST /api/im/messages/read", "POST /api/invite/list", "POST /resume/contact", "POST /upload/sign", "DELETE /api/draft/3", "DELETE /api/resume/3/education/9", "POST /track/share", "GET /share", "GET /share-to-hr", "POST /api/share-options/list", "POST /api/profile/join-date", "POST /api/invite-count", "PUT /api/apply-form", "POST /api/apply/save-draft", "PUT /api/apply-info", "POST /api/apply-records", "POST /api/outer/ats-apply/website/jobs", "POST /api/push-token", "POST /api/agreement/list", "POST /api/auth/sign-in", "POST /api/oss/sign", "POST /api/mail/list", "POST /api/profile/expected-pay", "POST /api/profile/interests", "PUT /api/notify-settings", "POST /api/profile/contact-info"];
const split = (line: string): [string, string] => { const [method, path] = line.split(" ") as [string, string]; return [method, `https://hr.example${path}`]; };

test("requests that tell others or answer them are told from those of an ordinary page", () => {
  for (const line of TELLS) assert.equal(requestTells(...split(line)), true, line);
  for (const line of KEEPS) assert.equal(requestTells(...split(line)), false, line);
});

test("after a look, an answer or a way out the page tells nobody anything by itself; going on may keep what was agreed", async () => {
  for (const [mode, isHeld] of [["look", true], ["answer", true], ["write", true], ["click", false]] as const) {
    const { guard, posts } = tab();
    await guard.arm(mode);
    assert.equal(await posts("https://hr.example/account/share"), isHeld, mode);
    assert.equal(await posts("https://hr.example/api/position/list"), false, mode);
  }
});
