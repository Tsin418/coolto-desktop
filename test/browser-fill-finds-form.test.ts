import assert from "node:assert/strict";
import test from "node:test";

import { findFormTab } from "../src/desktop/main/browser/browser-form-tab.js";
import { BrowserFormWaiting } from "../src/desktop/main/browser/browser-form-waiting.js";
import type { FormPageFacts } from "../src/desktop/main/browser/browser-form-page.js";

const JOB = { jdId: "jd-1", url: "https://hr.example/jobs/88" };
const saved = (jdId: string) => ({ jdId, title: "测试开发", company: "蓝湖", url: JOB.url });
const facts = (url: string, form: boolean): FormPageFacts =>
  ({ url, title: "投递申请表", lines: [], hasPassword: false, buttons: [],
    fields: form ? [{ name: "姓名", type: "text" }, { name: "手机", type: "tel" }] : [] }) as unknown as FormPageFacts;

function search(tabs: Array<{ id: string; url: string; form?: boolean; job?: string }>) {
  return findFormTab({
    job: JOB,
    tabs: tabs.map((tab) => ({ tabId: tab.id, contents: { isDestroyed: () => false, isLoading: () => false, tab } as never })),
    read: async (contents) => { const { tab } = contents as never as { tab: (typeof tabs)[number] }; return facts(tab.url, tab.form !== false); },
    trail: (id) => [id],
    jobOfPage: async ([id]) => { const job = tabs.find((tab) => tab.id === id)?.job; return job ? saved(job) : undefined; },
  });
}

test("the tab that already shows the form of this job is taken, the one used last first", async () => {
  assert.deepEqual(await search([
    { id: "job", url: JOB.url, form: false, job: "jd-1" },
    { id: "newer", url: "https://hr.example/apply", job: "jd-1" },
    { id: "older", url: "https://hr.example/apply", job: "jd-1" },
  ]), { tabId: "newer", sure: true });
  assert.deepEqual(await search([{ id: "a", url: "https://hr.example/jobs/88/apply" }]), { tabId: "a", sure: true });
});

test("a form of the same site that nothing ties to the job is only shown to the user", async () => {
  assert.deepEqual(await search([{ id: "a", url: "https://hr.example/apply" }]), { tabId: "a", sure: false });
  assert.equal(await search([{ id: "a", url: "https://other.example/apply" }]), undefined);
  assert.equal(await search([{ id: "a", url: "https://hr.example/apply", job: "jd-2" }]), undefined);
  assert.equal(await search([{ id: "a", url: JOB.url, form: false, job: "jd-1" }]), undefined);
});

function waiting() {
  const listeners: Array<(event: object, mouse: { type: string }) => void> = [];
  const on = (name: string, heard: (typeof listeners)[number]) => { if (name === "before-mouse-event") listeners.push(heard); };
  const page = { tabId: "t", url: JOB.url, form: false, job: "jd-1" as string | undefined, trail: [] as string[] };
  let filled = 0;
  let asked = 0;
  const waits = new BrowserFormWaiting({
    page: () => ({ tabId: page.tabId, contents: { isLoading: () => false, getURL: () => page.url, on } as never }),
    trail: () => [page.url, ...page.trail],
    jobOfPage: async () => (page.job ? saved(page.job) : undefined),
    hasForm: async () => page.form,
    fill: () => { filled += 1; },
    otherSite: () => { asked += 1; },
    changed: () => undefined,
  });
  waits.arm("jd-1", JOB.url);
  /** A press of the mouse on the page, as Electron reports it. */
  const press = async () => { await waits.check(); for (const heard of listeners) heard({}, { type: "mouseDown" }); };
  return { waits, page, press, filled: () => filled, asked: () => asked };
}

test("the form the user goes on to is filled once, without a second click", async () => {
  const { waits, page, press, filled } = waiting();
  await press();
  Object.assign(page, { tabId: "new-tab", url: "https://hr.example/apply", form: true });
  await waits.check();
  await waits.check();
  assert.equal(filled(), 1);
});

test("a page cannot bring itself to be filled, and another job's form is left alone", async () => {
  const alone = waiting();
  alone.page.form = true;
  await alone.waits.check();
  assert.equal(alone.filled(), 0, "the user did nothing yet");

  const other = waiting();
  await other.press();
  Object.assign(other.page, { form: true, job: "jd-2" });
  await other.waits.check();
  Object.assign(other.page, { job: undefined, url: "https://hr.example/apply" });
  await other.waits.check();
  assert.equal(other.filled(), 0);

  const stopped = waiting();
  await stopped.press();
  stopped.waits.stop("jd-2");
  assert.equal(stopped.waits.isFor("jd-1"), true, "another job's panel was closed");
  stopped.waits.stop("jd-1");
  stopped.page.form = true;
  await stopped.waits.check();
  assert.equal(stopped.filled(), 0);
});

test("another job's form on the same site is not taken for the next step of this one", async () => {
  const { waits, page, press, filled } = waiting();
  await press();
  // The page before it was this job's; this one belongs to no saved job, whatever it looks like.
  Object.assign(page, { job: undefined, url: "https://hr.example/career/other", trail: [JOB.url], form: true });
  await waits.check();
  assert.equal(filled(), 0);
});

test("a form on another site waits for a click there, unless the user opened that very site", async () => {
  const away = waiting();
  await away.press();
  Object.assign(away.page, { url: "https://ats.example/apply", form: true });
  await away.waits.check();
  await away.waits.check();
  assert.deepEqual([away.filled(), away.asked()], [0, 1]);

  const embedded = waiting();
  embedded.waits.opened("https://ats.example/embed/form");
  Object.assign(embedded.page, { tabId: "new", url: "https://ats.example/embed/form", form: true });
  await embedded.waits.check();
  assert.deepEqual([embedded.filled(), embedded.asked()], [1, 0]);
});

test("one page for every job: only its number says whose form it is", async () => {
  const at = (job: string, form: string) => findFormTab({
    job: { jdId: "jd-1", url: job }, trail: () => [], jobOfPage: async () => undefined,
    tabs: [{ tabId: "a", contents: { isDestroyed: () => false, isLoading: () => false } as never }], read: async () => facts(form, true),
  });
  assert.equal((await at("https://hr.example/career/detail?id=5", "https://hr.example/career/detail/apply?id=6"))?.sure, false);
  assert.equal((await at("https://hr.example/career/detail?id=5", "https://hr.example/career/detail/apply"))?.sure, false);
  assert.equal((await at("https://hr.example/career/detail?id=5", "https://hr.example/career/detail/apply?id=5"))?.sure, true);
});
