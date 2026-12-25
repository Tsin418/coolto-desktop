import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { BrowserReviewOrchestrator } = await import("../src/desktop/main/browser/browser-review-orchestrator.js");
const { BrowserPageWrites } = await import("../src/desktop/main/browser/browser-page-writes.js");
const { fillPermissionOfChat } = await import("../src/desktop/main/fill-permission.js");
const { createResumeUploadExecutor } = await import("../src/browser/resume-upload-executor.js");

const FORM = "https://hr.example/career/apply?id=5";

/** What the click on "fill in this form" allows, with a page that can move on. */
function harness(url = FORM) {
  const gate = new BrowserWriteAccessGate();
  const page = { tabId: "tab-1", url, held: "", clicks: 0 };
  const contents = { getURL: () => page.url, isDestroyed: () => false, getTitle: () => "" };
  const shown: string[] = [];
  const operator = new BrowserPageOperatorImpl(
    gate, { resolve: () => ({ tabId: page.tabId, origin: new URL(page.url).origin, webContents: contents }) as never },
    { start: async () => undefined },
    { onGranted() {}, onRevoked() {}, onAttention: () => shown.push("app"), onFillEnded: () => shown.push("ended") },
    { pick: async () => [] },
  );
  const log = (operator as unknown as { getFillLog(): unknown[] });
  let written: unknown[] = [];
  // As if a field had been filled in; the scripts of the page are tested elsewhere.
  log.getFillLog = () => written;
  const chat = fillPermissionOfChat(operator, "chat");
  const stop = new AbortController();
  return { gate, operator, page, shown, chat, stop, consent: operator.fillConsent,
    write: () => { written = [{ fillId: "name" }]; }, forget: () => { written = []; },
    open: () => operator.checkWriteAccess().ok };
}

test("a ticket is for the form on screen at the click, not for whatever the tab shows when it is used", () => {
  for (const url of [
    "https://hr.example/career/apply?id=6", "https://hr.example/career/detail?id=5", "https://hr.example/jobs/77/apply", "https://hr.example/",
  ]) {
    const made = harness();
    const ticket = made.consent.offer()!;
    made.page.url = url;
    assert.equal(made.consent.redeem(ticket, "chat"), false, url);
    assert.equal(made.open(), false);
  }
  const same = harness();
  const ticket = same.consent.offer()!;
  same.page.url = `${FORM}&utm_source=mail`;
  assert.equal(same.consent.redeem(ticket, "chat"), true, "the same form, with a mark of where the visit came from");
});

test("writing ends when the tab leaves the form while it is being filled", () => {
  for (const url of ["https://hr.example/career/apply?id=6", "https://hr.example/career/list", "https://hr.example/login"]) {
    const { chat, consent, stop, page, open } = harness();
    chat.take(consent.offer()!, stop.signal);
    assert.equal(open(), true);
    page.url = url;
    assert.equal(open(), false, url);
    page.url = FORM;
    assert.equal(open(), false, "coming back does not open it again");
  }
  const behind = harness();
  behind.chat.take(behind.consent.offer()!, behind.stop.signal);
  behind.shown.length = 0;
  behind.consent.sync(() => "https://hr.example/career/list");
  assert.equal(behind.open(), false, "also while another tab is in front");
  assert.deepEqual(behind.shown, ["ended"], "the browser stops saying that it fills this page, before the answer is over");
});

test("the form's own steps stay covered: after a press of the assistant, or further down the same address", () => {
  const { chat, consent, stop, page, open } = harness();
  chat.take(consent.offer()!, stop.signal);
  page.url = "https://hr.example/career/apply/draft-7?id=5";
  assert.equal(open(), true, "the page saved a draft of its own accord");
  consent.pressed();
  page.url = "https://hr.example/career/step-two";
  assert.equal(open(), true);
  page.url = "https://hr.example/career/step-three";
  assert.equal(open(), true);
  consent.left();
  page.url = "https://hr.example/career/apply";
  assert.equal(open(), false, "the user pressed back or typed an address: that is no step of the assistant");

  const other = harness("https://hr.example/jobs/88/apply");
  other.chat.take(other.consent.offer()!, other.stop.signal);
  other.consent.pressed();
  other.page.url = "https://hr.example/jobs/99/apply";
  assert.equal(other.open(), false, "a button that leads to another job ends it");
});

test("stopping ends writing at once, not when the answer has come to its end", () => {
  const { chat, consent, stop, open, operator, gate } = harness();
  chat.take(consent.offer()!, stop.signal);
  stop.abort();
  assert.equal(open(), false);
  assert.match((operator.checkWriteAccess() as { message: string }).message, /用户停止/u);
  chat.ended(true);
  assert.equal(gate.isGranted(), false);
  assert.equal(consent.offerNext(), undefined);
});

test("stopping in the browser ends it also when nothing has been filled in yet", () => {
  const { chat, consent, stop, open, operator } = harness();
  const review = new BrowserReviewOrchestrator({
    operator, activeWebContents: () => undefined, presentation: () => ({ locale: "zh-CN", theme: "light" }),
    emitFillProgress: () => undefined, emitReviewDecision: () => undefined, emitReviewComplete: () => undefined, emitCaptchaDetected: () => undefined,
  });
  chat.take(consent.offer()!, stop.signal);
  review.abortFill();
  assert.equal(open(), false);
  review.dispose();
});

test("a field that was on its way into the page when the user stopped is checked too, and nothing of a later fill is", async () => {
  const { chat, consent, stop, open, operator, gate, write, forget } = harness();
  const review = new BrowserReviewOrchestrator({
    operator, activeWebContents: () => undefined, presentation: () => ({ locale: "zh-CN", theme: "light" }),
    emitFillProgress: () => undefined, emitReviewDecision: () => undefined, emitReviewComplete: () => undefined, emitCaptchaDetected: () => undefined,
  });
  chat.take(consent.offer()!, stop.signal);
  review.abortFill();
  review.written();
  assert.equal(gate.isReviewing(), false, "nothing is there yet");
  write();
  review.written();
  assert.equal(gate.isReviewing(), true);
  assert.equal(open(), false);
  operator.exitReview();
  forget();
  chat.ended(false);

  const next = new AbortController();
  chat.take(consent.offer()!, next.signal);
  review.abortFill();
  chat.ended(false);
  chat.take(consent.offer()!, next.signal);
  write();
  review.written();
  assert.equal(gate.isReviewing(), false, "the next fill goes on after its first field");
  assert.equal(open(), true);
  review.dispose();
});

test("a review waits for the field that is being written, so that it is on the list", async () => {
  let finish = (): void => undefined;
  const written: string[] = [];
  const contents = { isDestroyed: () => false, isCrashed: () => false, getURL: () => FORM, mainFrame: undefined, executeJavaScript: async () => "", executeJavaScriptInIsolatedWorld: async () => "" };
  const ctx = { tabId: "t", origin: "https://hr.example", webContents: contents };
  const writes = new BrowserPageWrites({
    clicks: {}, names: { written() {} }, oneFill: () => true, requireGranted: () => ctx, onWritten: () => undefined,
    requireField: async () => ({ ctx, label: "姓名" }), fillLog: { has: () => false, record: (fillId: string) => { written.push(fillId); } },
    missed: { isAnswered: () => false, watch: async () => { await new Promise<void>((done) => { finish = done; }); return { elementType: "input", label: "姓名", valueBefore: "", valueAfter: "林晓然" }; } },
  } as never);
  const write = writes.fill("name", "林晓然");
  await new Promise((wait) => setTimeout(wait, 20));
  let isSettled = false;
  const settled = writes.settled()!.then(() => { isSettled = true; });
  await new Promise((wait) => setTimeout(wait, 20));
  assert.equal(isSettled, false);
  finish();
  await Promise.all([write, settled]);
  assert.deepEqual(written, ["name"]);
  assert.equal(writes.settled(), undefined, "with nothing under way the check opens at once");
});

test("what the form still asks is read before the stop, which ends reading too", async () => {
  const { chat, consent, stop, operator, write } = harness();
  const allowed: boolean[] = [];
  operator.readOpenFields = async () => { allowed.push(operator.checkWriteAccess().ok); return []; };
  const review = new BrowserReviewOrchestrator({
    operator, activeWebContents: () => undefined, presentation: () => ({ locale: "zh-CN", theme: "light" }),
    emitFillProgress: () => undefined, emitReviewDecision: () => undefined, emitReviewComplete: () => undefined, emitCaptchaDetected: () => undefined,
  });
  chat.take(consent.offer()!, stop.signal);
  write();
  review.abortFill();
  assert.deepEqual(allowed, [true]);
  assert.equal(operator.checkWriteAccess().ok, false);
  review.dispose();
});

test("what was filled in on a form that is gone neither covers the next page with a review nor holds up the next form", async () => {
  const OTHER = "https://hr.example/career/apply?id=6";
  const { chat, consent, stop, open, operator, page, gate, write, shown } = harness();
  chat.take(consent.offer()!, stop.signal);
  write();
  page.url = OTHER;
  assert.equal(open(), false);
  chat.ended(false);

  const { BrowserOverlayPoller } = await import("../src/desktop/main/browser/browser-overlay-poller.js");
  const scripts: string[] = [];
  const contents = (found: number) => ({
    isDestroyed: () => false, insertCSS: async () => "css", removeInsertedCSS: async () => undefined,
    executeJavaScriptInIsolatedWorld: async (_world: number, [source]: Array<{ code: string }>) => {
      const injects = source!.code.includes("const RECORDS =");
      scripts.push(injects ? "inject" : "other");
      return injects ? { ok: true, injectedCount: found } : { ok: true, decisions: {} };
    },
  }) as never;
  const look = async (found: number) => {
    const poller = new BrowserOverlayPoller();
    const errors: string[] = [];
    await poller.start(contents(found), [{ fillId: "name" }] as never, { locale: "zh-CN", theme: "light" }, {
      onDecision: () => undefined, onComplete: () => undefined, onError: (message) => errors.push(message), formLeft: () => consent.hasLeft(),
    });
    const active = poller.isActive();
    await poller.stop("complete");
    return { errors, active };
  };
  assert.deepEqual(await look(0), { errors: ["form_left"], active: false });
  assert.equal(scripts.at(-1), "other", "the page is uncovered again");
  assert.deepEqual(await look(1), { errors: [], active: true }, "fields that are still there are checked");

  shown.length = 0;
  const cleared: unknown[] = [];
  (operator as unknown as { getFillLog(): unknown[] }).getFillLog = () => gate.isEnded() ? [{ fillId: "name" }] : cleared;
  assert.equal(consent.redeem(consent.offer()!, "another chat"), true, "the form that is open now needs no card");
  assert.equal(open(), true);
  assert.equal(consent.hasLeft(), false);
  page.url = FORM;
  assert.equal(open(), false);
});

test("back at a form that was left, what was filled in there still has to be checked first", () => {
  const { chat, consent, stop, open, page, write } = harness();
  chat.take(consent.offer()!, stop.signal);
  write();
  page.url = "https://hr.example/career/list";
  assert.equal(open(), false);
  chat.ended(false);
  page.url = FORM;
  assert.equal(consent.hasLeft(), false);
  assert.equal(consent.redeem(consent.offer()!, "another chat"), false);
});

test("a request that was stopped before it began takes its ticket with it", () => {
  const { chat, consent } = harness();
  const ticket = consent.offer()!;
  chat.ended(true, ticket);
  assert.equal(consent.redeem(ticket, "chat"), false);
  assert.equal(consent.offerNext(), undefined);
});

test("the click covers this form only: no other pages, tabs or downloads", () => {
  const { chat, consent, stop, operator } = harness();
  chat.take(consent.offer()!, stop.signal);
  assert.equal(operator.checkWriteAccess().ok, true);
  const leaving = operator.checkWriteAccess(true);
  assert.equal(leaving.ok, false);
  assert.match((leaving as { message: string }).message, /request_write_access/u);
  chat.ended(false);
  operator.grantWriteAccess("card");
  assert.equal(operator.checkWriteAccess(true).ok, true, "what a card allowed stays as it was");
});

test("the next page is covered only while it is the same saved job's", () => {
  const { chat, consent, stop, page } = harness();
  chat.take(consent.offer()!, stop.signal);
  consent.about("jd-1");
  chat.ended(false);
  page.url = "https://hr.example/career/apply/2?id=5";
  assert.equal(consent.offerNext("jd-2"), undefined);
  assert.equal(consent.offerNext(undefined), undefined, "a page nobody can place");
  assert.ok(consent.offerNext("jd-1"));
  page.url = "https://hr.example/career/apply/2?id=6";
  assert.equal(consent.offerNext("jd-1"), undefined);
});

test("an accepted upload card goes on with the fill it belongs to, and with no other", () => {
  const goesOn = (change: (made: ReturnType<typeof harness>) => void, stopped = false, wrote = true) => {
    const made = harness();
    made.chat.take(made.consent.offer()!, made.stop.signal);
    if (wrote) made.write();
    made.chat.ended(stopped);
    assert.equal(made.open(), false);
    change(made);
    fillPermissionOfChat(made.operator, "chat").goOn(new AbortController().signal);
    return made.open();
  };
  assert.equal(goesOn(() => undefined), true);
  assert.equal(goesOn(() => undefined, false, false), true, "the resume comes first and nothing is filled in yet");
  assert.equal(goesOn(() => undefined, true), false, "the user stopped");
  assert.equal(goesOn(({ page }) => { page.url = "https://hr.example/career/apply?id=6"; }), false);
  assert.equal(goesOn(({ page }) => { page.tabId = "tab-2"; }), false);
  assert.equal(goesOn(({ operator, forget }) => { forget(); operator.revokeWriteAccess("browser-closed"); }), false);
  const other = harness();
  other.chat.take(other.consent.offer()!, other.stop.signal);
  other.chat.ended(false);
  fillPermissionOfChat(other.operator, "another chat").goOn(new AbortController().signal);
  assert.equal(other.open(), false);
});

test("asking again after a failed answer works in the same chat; what another chat wrote is not taken over", () => {
  const made = harness();
  made.chat.take(made.consent.offer()!, made.stop.signal);
  made.write();
  made.chat.ended(false);
  assert.equal(made.consent.redeem(made.consent.offer()!, "chat"), true);
  made.consent.runEnded("chat", false);
  assert.equal(made.consent.redeem(made.consent.offer()!, "another chat"), false);
});

test("a card for one upload keeps what was filled in before it on the list to check", async () => {
  const calls: string[] = [];
  const operator = { activeWriteTarget: () => ({ tabId: "t", origin: "https://hr.example" }), isWriteAccessGranted: () => false,
    checkWriteAccess: () => ({ ok: false, message: "" }), isReviewing: () => false, getFillLog: () => [{ fillId: "name" }],
    grantWriteAccess: () => calls.push("grant"), revokeWriteAccess: () => calls.push("revoke"), endWriteAccess: () => calls.push("end"),
    uploadFile: async () => { calls.push("upload"); return { cancelled: false, filenames: ["x.pdf"], fileCount: 1 }; } };
  const payload = { kind: "library", id: "r-1", hash: "h", title: "简历", filename: "x.pdf", fillId: "f", fieldLabel: "简历", tabId: "t", origin: "https://hr.example" };
  const source = { describe: async () => payload, stage: async () => "C:/x.pdf" };
  await createResumeUploadExecutor(operator as never, { library: source } as never).execute({ payload } as never);
  assert.deepEqual(calls, ["grant", "upload", "end"]);
});

test("what the user or the site put into a field is not replaced; what this fill wrote may be corrected", async () => {
  const kept: string[] = [];
  const attempt = async (held: string, text: string, over: { own?: boolean; card?: boolean } = {}) => {
    let wrote = false;
    kept.length = 0;
    const contents = { isDestroyed: () => false, isCrashed: () => false, getURL: () => FORM, mainFrame: undefined,
      executeJavaScript: async () => held, executeJavaScriptInIsolatedWorld: async () => held };
    const ctx = { tabId: "t", origin: "https://hr.example", webContents: contents };
    const writes = new BrowserPageWrites({
      clicks: {}, names: { written() {} }, oneFill: () => !over.card, requireGranted: () => ctx, onWritten: () => undefined,
      requireField: async () => ({ ctx, label: "姓名" }), fillLog: { has: () => over.own === true, record: () => undefined },
      missed: { isAnswered: () => false, kept: (...what: string[]) => { kept.push(...what); }, watch: async () => { wrote = true; return { elementType: "input", label: "姓名", valueBefore: "", valueAfter: text }; } },
    } as never);
    const error = await writes.fill("name", text).then(() => "", (cause: Error) => cause.message);
    return wrote ? "written" : error;
  };
  // A dial code the site put in front of a phone number is not an answer yet.
  assert.equal(await attempt("+31", "+86 13800000000"), "written");
  assert.match(await attempt("+31", "13800000000"), /已经有内容/u);
  assert.match(await attempt("+31 6 1234", "+86 13800000000"), /已经有内容/u);
  assert.match(await attempt("陈小雨", "王大明"), /已经有内容.*没有改动/u);
  assert.deepEqual(kept, ["t", "name", "姓名", "陈小雨"], "and the list for the user says so");
  assert.equal(await attempt("陈小雨", "王大明", { own: true }), "written");
  assert.equal(await attempt("陈小雨", "王大明", { card: true }), "written", "a card named the change, and the review can undo it");
  assert.equal(await attempt("", "王大明"), "written");
  assert.equal(await attempt("+86 ", "+86 13800138000"), "written", "only added to");
});
