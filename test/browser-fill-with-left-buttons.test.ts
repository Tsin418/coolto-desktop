import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { FORM_INSTRUCTIONS } from "../src/browser/form-instructions.js";
import { BrowserFillTicket } from "../src/desktop/main/browser/browser-fill-ticket.js";
import { browserJobsMessages } from "../src/desktop/renderer/src/i18n/catalog-browser-jobs.js";
import { clickAsStep } from "../src/desktop/main/browser/browser-fill-consent-host.js";
import { closeWindows, fillWindow, SETTLED_MS, soon } from "./support/fill-window.js";

// One click on "fill in this form", and buttons that the assistant leaves to the user on the way.

afterEach(closeWindows);

const NEXT_STEP = "https://hr.example/career/attachments";
const REJECTED = { action: "rejected", acceptedCount: 0, rejectedCount: 2 } as const;

/** Filled in, one button left, and the answer has come to its end. */
async function leftOne(over: Parameters<typeof fillWindow>[0] = {}) {
  const h = fillWindow(over);
  await h.start();
  assert.equal(h.leave(0), true);
  h.chat.ended(false);
  await soon();
  return h;
}

test("after the user pressed what was left, the chat goes on with the same permission and no card", async () => {
  const h = await leftOne();
  assert.equal(h.open(), false, "nothing is written while the user is at it");
  h.press(0);
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 2);
  const { intent, button, ticket, show } = h.handed[1]!;
  assert.deepEqual({ intent, button, show }, { intent: "pressed", button: "就这份", show: false });
  h.chat.take(ticket, new AbortController().signal);
  assert.equal(h.open(), true);
});

test("all buttons of a page are pressed before the chat goes on, once", async () => {
  const h = fillWindow();
  await h.start();
  h.leave(0); h.leave(1);
  h.chat.ended(false);
  await soon();
  h.press(0);
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 1);
  assert.deepEqual(h.forms.view()?.next, { text: "搞定", place: "bottom" });
  h.press(1);
  await delay(SETTLED_MS);
  assert.deepEqual(h.handed.slice(1).map(({ intent }) => intent), ["pressed"]);
  assert.ok(h.handed[1]!.ticket);
});

test("another job, another site, or everything turned down: the user is asked on a card again", async () => {
  const otherJob = await leftOne();
  otherJob.state.jdId = "jd-2";
  otherJob.press(0);
  const otherSite = await leftOne();
  otherSite.press(0, { types: ["pointerdown"] });
  await soon();
  otherSite.arrive("https://forms.example/apply?id=5");
  const rejected = await leftOne();
  rejected.forms.reviewFinished(REJECTED);
  rejected.press(0);
  await delay(SETTLED_MS);
  for (const h of [otherJob, otherSite, rejected]) {
    assert.equal(h.handed.length, 2);
    assert.deepEqual({ ticket: h.handed[1]!.ticket, show: h.handed[1]!.show }, { ticket: undefined, show: true });
    assert.equal(h.open(), false);
  }
});

test("a press that nobody saw goes on, but asks before anything is written", async () => {
  const h = await leftOne();
  h.forms.goOnAfterPress(false);
  await delay(SETTLED_MS);
  assert.deepEqual({ intent: h.handed[1]!.intent, ticket: h.handed[1]!.ticket }, { intent: "pressed", ticket: undefined });
});

test("after a stop, a closed notice, a typed address or a closed window an old button starts nothing", async () => {
  const ends: Record<string, (h: Awaited<ReturnType<typeof leftOne>>) => void> = {
    "stop on the page": (h) => h.forms.stopped(),
    "stop of the permission": (h) => h.consent.stop(),
    "stop in the chat, which has gone on": (h) => {
      const stop = new AbortController();
      h.chat.take(undefined, stop.signal);
      stop.abort();
    },
    "closed notice": (h) => h.forms.dismiss(),
    "typed address": (h) => h.forms.wentElsewhere(true),
    "closed window": (h) => h.forms.closed(),
  };
  await Promise.all(Object.entries(ends).map(async ([name, end]) => {
    const h = await leftOne();
    end(h);
    await soon();
    h.press(0);
    await delay(SETTLED_MS);
    assert.equal(h.handed.length, 1, name);
    assert.equal(h.consent.offerNext("jd-1"), undefined, name);
    assert.notEqual(h.forms.view()?.notice, "press_by_hand", name);
  }));
});

test("a stop right after the press counts too", async () => {
  const h = await leftOne();
  h.press(0);
  await delay(500);
  h.consent.stop();
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 1);
});

test("asking for the form again starts from nothing: the old button leads nowhere", async () => {
  const h = await leftOne();
  h.forms.fill();
  await soon();
  h.press(0);
  await delay(SETTLED_MS);
  assert.deepEqual(h.handed.map(({ intent }) => intent), ["fill_form", "fill_form"]);
  h.chat.take(h.handed[1]!.ticket, new AbortController().signal);
  assert.equal(h.open(), true, "and the new click counts");
});

test("the page that a press on a left button opens is a step of the form, also before the press is dealt with", async () => {
  const h = fillWindow();
  await h.start();
  h.leave(0);
  await soon();
  h.press(0, { types: ["pointerdown"] });
  await soon();
  h.arrive(NEXT_STEP);
  assert.equal(h.open(), true);
  h.chat.ended(false);
  await delay(SETTLED_MS);
  assert.ok(h.handed[1]?.ticket, "and the next page is written without a card");
});

test("another job, another site, or any other way to the same page ends the filling", async () => {
  const cases: Record<string, (h: ReturnType<typeof fillWindow>) => Promise<void> | void> = {
    "another job": async (h) => { h.press(0); await soon(); h.arrive("https://hr.example/career/apply?id=6"); },
    "another job after a step": async (h) => {
      h.press(0); await soon(); h.arrive(NEXT_STEP, { inPage: true });
      assert.equal(h.open(), true);
      h.arrive("https://hr.example/career/apply?id=6");
    },
    "another site": async (h) => { h.press(0); await soon(); h.arrive("https://forms.example/apply?id=5"); },
    "no press at all": (h) => h.arrive(NEXT_STEP),
    "a press on something else": async (h) => { h.contents.emit("before-mouse-event", {}, { type: "mouseDown" }); await soon(); h.arrive(NEXT_STEP); },
    "a press on something else right after": async (h) => {
      h.press(0); await soon(); h.contents.emit("before-mouse-event", {}, { type: "mouseDown" }); h.arrive(NEXT_STEP);
    },
    "a press that the page made up": async (h) => { h.press(0, { byUser: false }); await soon(); h.arrive(NEXT_STEP); },
    "back or forward": async (h) => { h.press(0); await soon(); h.forms.wentElsewhere(); h.arrive(NEXT_STEP); },
    "a typed address": async (h) => { h.press(0); await soon(); h.forms.wentElsewhere(true); h.arrive(NEXT_STEP); },
  };
  for (const [name, go] of Object.entries(cases)) {
    const h = fillWindow();
    await h.start();
    h.leave(0);
    await soon();
    await go(h);
    assert.equal(h.open(), false, name);
  }
});

test("the user stays on the page while a button waits there; without one the chat comes forward", async () => {
  const h = await leftOne();
  assert.deepEqual(h.shown, []);
  const none = fillWindow();
  await none.start();
  none.chat.ended(false);
  assert.deepEqual(none.shown, ["app"]);
});

test("the bar says one thing at a time, and what is on screen", async () => {
  const h = fillWindow();
  await h.start();
  h.leave(0);
  assert.equal(h.forms.view()?.notice, "filling");
  h.chat.ended(false);
  assert.equal(h.forms.view()?.notice, "press_by_hand");
  h.state.facts.notice = "other_site";
  assert.equal(h.forms.view()?.notice, "press_by_hand");
  h.operator.isReviewing = () => true;
  assert.equal(h.forms.view()?.notice, "other_site", "the button lies under the review");
  h.operator.isReviewing = () => false;
  h.state.facts.notice = "sent";
  assert.equal(h.forms.view()?.notice, "sent");
});

test("a press while the answer is still being written waits for its end, and its permission does not run out", async () => {
  const h = fillWindow();
  await h.start();
  h.leave(0);
  await soon();
  h.press(0);
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 1);
  assert.equal(h.open(), true, "what is being filled in goes on meanwhile");
  h.chat.ended(false);
  await delay(SETTLED_MS);
  assert.ok(h.handed[1]?.ticket);
});

test("a stop in the chat ends the filling and the buttons at once, not when the answer is over", async () => {
  const h = fillWindow();
  const stop = await h.start();
  h.leave(0);
  await soon();
  stop.abort();
  assert.equal(h.open(), false);
  assert.equal(h.forms.view()?.notice, null);
  h.press(0);
  h.chat.ended(true);
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 1);
});

test("another chat that is stopped leaves the buttons of this one alone", async () => {
  const h = await leftOne();
  const stop = new AbortController();
  h.chatOf("other").take(undefined, stop.signal);
  stop.abort();
  assert.equal(h.forms.view()?.notice, "press_by_hand");
});

test("a page that says the application arrived takes its buttons away", async () => {
  const h = await leftOne();
  h.state.facts.notice = "sent";
  h.forms.guide.settled(false);
  h.press(0);
  await delay(SETTLED_MS);
  assert.equal(h.handed.length, 1);
  h.state.facts.notice = null;
  assert.equal(h.forms.view()?.notice, null);
});

test("what the chat is told after a press leaves alone what the user typed", () => {
  for (const text of [FORM_INSTRUCTIONS.pressed, FORM_INSTRUCTIONS.pressed_unnamed]) {
    assert.match(text, /已经有内容的不要改/u);
    assert.match(text, /提交由我自己点/u);
    assert.ok(browserJobsMessages[text], "and it has English words");
  }
});

test("a ticket is not given up while the answer before it is still being written", async () => {
  let isBusy = true; let stalls = 0;
  const ticket = new BrowserFillTicket({ busy: () => isBusy, stalled: () => { stalls += 1; }, stallMs: 10 });
  ticket.issue({ tabId: "tab", origin: "https://hr.example", url: "https://hr.example/apply" });
  await delay(60);
  assert.equal(stalls, 0);
  assert.ok(ticket.waiting);
  isBusy = false;
  await delay(60);
  assert.equal(stalls, 1, "told once");
  assert.equal(ticket.waiting, undefined);
  ticket.drop();
});

test("a click that was left to the user, or refused, is no press of the assistant: another link still ends the filling", async () => {
  const clicks: Record<string, () => Promise<{ left?: string }>> = {
    left: async () => { throw new Error("left_to_user"); },
    "held back": async () => ({ left: "left_to_user" }),
    pressed: async () => ({}),
  };
  for (const [name, click] of Object.entries(clicks)) {
    const h = fillWindow();
    await h.start();
    await clickAsStep(h.consent, { tabId: "tab", origin: "https://hr.example", webContents: h.contents as never }, click).catch(() => undefined);
    h.leave(0);
    await soon();
    h.contents.emit("before-mouse-event", {}, { type: "mouseDown" });
    h.arrive(NEXT_STEP);
    assert.equal(h.open(), name === "pressed", name);
  }
});
