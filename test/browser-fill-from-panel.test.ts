import assert from "node:assert/strict";
import test from "node:test";

import { BrowserPageForms } from "../src/desktop/main/browser/browser-page-forms.js";

function setup(view: { form: boolean; embedded?: string }, over: { taken?: boolean; loading?: number } = {}) {
  let loading = over.loading ?? 0;
  const forms = new BrowserPageForms({
    tabs: () => ({ activeTab: () => ({ id: "t", view: { webContents: {
      isDestroyed: () => false, getURL: () => "https://hr.example/apply", isLoading: () => loading-- > 0,
    } } }) }) as never,
    taken: () => over.taken ?? false, mayWrite: () => false, handOver: () => undefined, changed: () => undefined,
  });
  let filled = 0;
  forms.guide.look = async () => undefined;
  forms.guide.view = () => ({ notice: null, ...view });
  forms.fill = () => { filled += 1; };
  return { forms, filled: () => filled };
}

test("the page is filled once it has loaded and shows a form", async () => {
  const { forms, filled } = setup({ form: true }, { loading: 3 });
  assert.equal(await forms.fillWhenShown(100, 5), "filling");
  assert.equal(filled(), 1);
});

test("nothing is filled on a page without a form, in an embedded one, or while the assistant works", async () => {
  for (const [expected, made] of [
    ["no_form", setup({ form: false })], ["embedded", setup({ form: false, embedded: "ats.example" })],
    ["busy", setup({ form: true }, { taken: true })],
  ] as const) {
    assert.equal(await made.forms.fillWhenShown(20, 5), expected);
    assert.equal(made.filled(), 0);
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
