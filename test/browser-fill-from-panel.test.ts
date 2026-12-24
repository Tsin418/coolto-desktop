import assert from "node:assert/strict";
import test from "node:test";

import { BrowserPageForms } from "../src/desktop/main/browser/browser-page-forms.js";

const JOB = { jdId: "jd-1", url: "https://hr.example/jobs/88" };

function setup(view: { form: boolean; embedded?: string }, over: { taken?: boolean; loading?: number; url?: string; job?: string } = {}) {
  let loading = over.loading ?? 0;
  const page = { id: "t", url: over.url ?? "https://hr.example/apply" };
  const pressed: Array<(event: object, mouse: { type: string }) => void> = [];
  const forms = new BrowserPageForms({
    tabs: () => ({ activeTab: () => ({ id: page.id, view: { webContents: {
      on: (name: string, heard: (typeof pressed)[number]) => { if (name === "before-mouse-event") pressed.push(heard); },
      isDestroyed: () => false, getURL: () => page.url, isLoading: () => loading-- > 0,
    } } }), allTabs: () => [], trail: () => [page.url, JOB.url] }) as never,
    taken: () => over.taken ?? false, mayWrite: () => false, handOver: () => undefined, changed: () => undefined,
  });
  let filled = 0;
  const asked: string[] = [];
  forms.setJobLookup(async () => ({ jdId: over.job ?? JOB.jdId, title: "测试开发", company: "蓝湖", url: JOB.url }));
  forms.guide.look = async () => undefined;
  forms.guide.view = () => ({ notice: null, ...view });
  forms.guide.ask = (notice) => { asked.push(notice); };
  forms.fill = () => { filled += 1; };
  /** As the panel does: first it asks for an open form, then for the filling. */
  const run = async (waitMs: number) => { await forms.showFormTab(JOB); return forms.fillForJob(JOB.jdId, waitMs, 5); };
  const press = () => { for (const heard of pressed) heard({}, { type: "mouseDown" }); };
  return { forms, page, run, press, asked, filled: () => filled };
}

test("the page is filled once it has loaded and shows a form", async () => {
  const { run, filled } = setup({ form: true }, { loading: 3 });
  assert.equal(await run(100), "filling");
  assert.equal(filled(), 1);
});

test("nothing is filled on a page without a form, in an embedded one, or while the assistant works", async () => {
  for (const [expected, made] of [
    ["no_form", setup({ form: false })], ["embedded", setup({ form: false, embedded: "ats.example" })],
    ["busy", setup({ form: true }, { taken: true })],
  ] as const) {
    assert.equal(await made.run(20), expected);
    assert.equal(made.filled(), 0);
    made.forms.closed();
  }
});

test("the question for a company name does not stay beside a later notice", () => {
  const { forms } = setup({ form: true });
  let notice: "ready" | "continuing" = "ready";
  forms.guide.view = () => ({ notice, form: true });
  forms.askCompany();
  assert.equal(forms.view()?.askCompany, true);
  notice = "continuing";
  assert.equal(forms.view()?.askCompany, undefined);
});

test("a form of another job, or one nobody asked for, is not filled for this one", async () => {
  const other = setup({ form: true }, { job: "jd-2" });
  assert.equal(await other.run(20), "no_form");
  assert.equal(other.filled(), 0);
  other.forms.closed();
  const unasked = setup({ form: true });
  assert.equal(await unasked.forms.fillForJob(JOB.jdId, 20, 5), "no_form");
  assert.equal(unasked.filled(), 0);
});

test("a job link that leads to the form on another site asks the user to look at that site first", async () => {
  const away = setup({ form: true }, { url: "https://ats.example/form" });
  assert.equal(await away.run(20), "other_site");
  assert.deepEqual([away.asked, away.filled()], [["other_site"], 0]);
  assert.equal(await setup({ form: true }, { url: "https://www.hr.example/form" }).run(20), "filling", "the same site by its other name");
});

test("closing the panel while the page is still loading starts nothing", async () => {
  const { forms, run, filled } = setup({ form: true }, { loading: 6 });
  const started = run(500);
  await new Promise((resolve) => setTimeout(resolve, 10));
  forms.stopWaiting(JOB.jdId);
  assert.equal(await started, "no_form");
  assert.equal(filled(), 0);
});

test("the browser says on the page of the job that filling starts by itself, until the user closes that", async () => {
  const { forms, run } = setup({ form: false });
  await run(10);
  assert.equal(forms.view()?.notice, "waiting");
  forms.dismiss();
  assert.equal(forms.view()?.notice, null);
});

test("a form opened in a new tab right away, while the page of the job is still looked at, is filled too", async () => {
  const view = { form: false };
  const { page, run, press, filled, forms } = setup(view);
  const started = run(2_000);
  await new Promise((resolve) => setTimeout(resolve, 30));
  press();
  page.id = "new";
  view.form = true;
  assert.equal(await started, "no_form");
  await new Promise((resolve) => setTimeout(resolve, 1_300));
  assert.equal(filled(), 1);
  forms.closed();
});
