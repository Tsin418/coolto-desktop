import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { BrowserPageForms } = await import("../src/desktop/main/browser/browser-page-forms.js");
const { sanitizeAgentPromptInput } = await import("../src/desktop/main/agent-prompt-input.js");

const FORM = "https://hr.example/apply";

// The click on "fill in this form" is the permission; before, the user had to accept a card as well.
function harness(url = FORM) {
  const gate = new BrowserWriteAccessGate();
  const active = { tabId: "tab-1", origin: new URL(url).origin as string | null, webContents: {} };
  const operator = new BrowserPageOperatorImpl(
    gate, { resolve: () => active as never }, { start: async () => undefined },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  return { gate, operator, active, consent: operator.fillConsent, open: () => operator.checkWriteAccess().ok };
}

test("a ticket made at the click opens writing once, for the chat that sends the request", () => {
  const { consent, open } = harness();
  const ticket = consent.offer()!;
  assert.equal(open(), false, "nothing is writable before the request is sent");
  assert.equal(consent.redeem("made-up", "chat"), false);
  assert.equal(consent.redeem(ticket, "chat"), true);
  assert.equal(open(), true);
  consent.runEnded("chat", false);
  assert.equal(open(), false);
  assert.equal(consent.redeem(ticket, "chat"), false, "the same ticket does not work twice");
});

test("the ticket is for that tab and site only, and dies with leaving, stopping and time", () => {
  for (const change of [
    (h: ReturnType<typeof harness>) => { h.active.tabId = "tab-2"; },
    (h: ReturnType<typeof harness>) => { h.active.origin = "https://elsewhere.example"; },
    (h: ReturnType<typeof harness>) => { h.consent.sync(() => "https://elsewhere.example"); },
    (h: ReturnType<typeof harness>) => { h.operator.revokeWriteAccess("user"); },
  ]) {
    const made = harness();
    const ticket = made.consent.offer()!;
    change(made);
    assert.equal(made.consent.redeem(ticket, "chat"), false);
    assert.equal(made.open(), false);
  }
  const slow = harness();
  const ticket = slow.consent.offer()!;
  const now = Date.now;
  Date.now = () => now() + 6 * 60_000;
  try { assert.equal(slow.consent.redeem(ticket, "chat"), false); } finally { Date.now = now; }
});

test("sites that forbid writing get no ticket, and another application starts from nothing", () => {
  assert.equal(harness("https://www.zhipin.com/job").consent.offer(), undefined);
  const restarted = harness();
  const ticket = harness().consent.offer()!;
  assert.equal(restarted.consent.redeem(ticket, "chat"), false);
});

test("the next page of the same form needs no second click; another site does", () => {
  const { consent, active } = harness();
  assert.equal(consent.offerNext(), undefined, "nobody clicked yet");
  consent.redeem(consent.offer()!, "chat");
  consent.runEnded("chat", false);
  assert.ok(consent.offerNext());
  active.origin = "https://elsewhere.example";
  assert.equal(consent.offerNext(), undefined);
  active.origin = "https://hr.example";
  consent.redeem(consent.offer()!, "chat");
  consent.runEnded("chat", true);
  assert.equal(consent.offerNext(), undefined, "the user stopped the answer");
});

test("one fill does not include an upload, and ends once the user has checked it", async () => {
  const { consent, operator, gate, open } = harness();
  consent.redeem(consent.offer()!, "chat");
  await assert.rejects(operator.uploadFile("f1"), /不包含上传/u);
  // As enterReview does, which needs something written first.
  gate.setReviewing(true);
  consent.reviewStarted();
  consent.runEnded("chat", false);
  assert.equal(operator.isReviewing(), true, "the check on the page stays");
  operator.exitReview();
  operator.endOneFill();
  assert.equal(gate.isGranted(), false);
  assert.equal(open(), false);
  // A permission accepted on a card goes on as before.
  operator.grantWriteAccess("card");
  operator.endOneFill();
  assert.equal(open(), true);
});

test("a fill asked for on the page is handed over with a ticket, and the main window stays where it is", async () => {
  const sent: Array<{ ticket?: string | undefined; show: boolean }> = [];
  const { consent } = harness();
  const forms = new BrowserPageForms({
    tabs: () => ({ activeTab: () => ({ id: "t", view: { webContents: {
      isDestroyed: () => false, getURL: () => FORM, getTitle: () => "投递申请表", isLoading: () => false } },
      getState: () => ({ title: "投递申请表", url: FORM }) }), trail: () => [] }) as never,
    taken: () => false, mayWrite: () => false, changed: () => undefined,
    handOver: (page, show) => { sent.push({ ticket: page.ticket, show }); },
    consent: () => consent,
  });
  forms.fill();
  forms.fill();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1, "a double click asks once");
  assert.ok(sent[0]!.ticket);
  assert.equal(sent[0]!.show, false);
  // A request of the window that no press of the user stands behind gets the card, as before.
  consent.forget();
  forms.fill(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sent[1], { ticket: undefined, show: true });
});

test("the ticket survives the check of a prompt, and nothing else passes for one", () => {
  const input = { conversationId: "c-1", text: "填" };
  assert.equal(sanitizeAgentPromptInput({ ...input, fillTicket: "0b6c1f9e-1a2b" }).fillTicket, "0b6c1f9e-1a2b");
  assert.equal("fillTicket" in sanitizeAgentPromptInput({ ...input, fillTicket: { id: 1 } as never }), false);
});

test("after the answer nothing counts as allowed, so a card for one upload stays one upload", () => {
  const { consent, operator, gate } = harness();
  consent.redeem(consent.offer()!, "chat");
  assert.equal(operator.isWriteAccessGranted(), true);
  consent.runEnded("chat", false);
  assert.equal(operator.isWriteAccessGranted(), false);
  assert.equal(gate.isGranted(), false, "nothing was written, so nothing is kept");
});

test("closing the browser ends the wait for a form", async () => {
  let looked = 0;
  const forms = new BrowserPageForms({
    tabs: () => ({ activeTab: () => ({ id: "t", view: { webContents: {
      isDestroyed: () => false, getURL: () => FORM, isLoading: () => false } } }), trail: () => [], allTabs: () => [] }) as never,
    taken: () => false, mayWrite: () => false, handOver: () => undefined, changed: () => undefined,
  });
  forms.setJobLookup(async () => ({ jdId: "jd-1", title: "", company: "", url: FORM }));
  forms.guide.look = async () => { looked += 1; };
  forms.guide.view = () => ({ notice: null, form: false });
  await forms.showFormTab({ jdId: "jd-1", url: FORM });
  assert.equal(await forms.fillForJob("jd-1", 20, 5), "no_form");
  forms.closed();
  const before = looked;
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  assert.equal(looked, before);
});
