import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const modulePath = "../src/desktop/renderer/src/app/open-forms.js";
const { OpenForms } = await import(modulePath) as typeof import("../src/desktop/renderer/src/app/open-forms.js");

/** A dialog and a field in it, as far as the question before quitting looks at them. */
function form(heading: string, options: { dialog?: boolean; settings?: boolean } = {}) {
  const dialog = {
    unsaved: null as string | null,
    isConnected: true, closest: () => null,
    getAttribute: (name: string) => name === "data-unsaved" ? dialog.unsaved : null,
    matches: () => options.settings === true, querySelector: () => ({ textContent: ` ${heading} ` }),
  };
  const field = (typed = true) => ({
    isConnected: true, getAttribute: () => null, querySelector: () => null, matches: () => typed,
    closest: () => options.dialog === false ? null : dialog,
  });
  return { dialog, field };
}

test("text typed into an open dialog is asked about by the dialog's name until it closes", () => {
  const forms = new OpenForms();
  const jd = form("编辑 JD");
  assert.deepEqual(forms.titles(), []);
  forms.note(jd.field());
  forms.note(jd.field());
  assert.deepEqual(forms.titles(), ["编辑 JD"]);
  jd.dialog.isConnected = false; // Saved or cancelled.
  assert.deepEqual(forms.titles(), []);
});

test("checkboxes, page fields and settings hold no work that quitting could lose", () => {
  const forms = new OpenForms();
  forms.note(form("记录投递").field(false));
  forms.note(form("搜索", { dialog: false }).field());
  forms.note(form("设置", { settings: true }).field());
  assert.deepEqual(forms.titles(), []);
});

// The page of the personal information stays open after saving.
test("a dialog that stays open after saving or cancelling says that nothing is unsaved", () => {
  const forms = new OpenForms();
  const profile = form("个人信息");
  profile.dialog.unsaved = "true";
  forms.note(profile.field());
  assert.deepEqual(forms.titles(), ["个人信息"]);
  profile.dialog.unsaved = "false";
  assert.deepEqual(forms.titles(), []);
});

test("the question before quitting is not hidden behind the dialog it asks about", async () => {
  const css = await readFile("src/desktop/renderer/src/styles/profile-dialog.css", "utf8");
  assert.doesNotMatch(css.match(/\.profile-dialog-backdrop \{[^}]*\}/u)?.[0] ?? "", /z-index/u);
});

// The words in the apply sheet are saved as they are typed; only its form of requirements is not.
test("the apply sheet is not asked about, the form of a job's requirements in it is", async () => {
  const forms = new OpenForms();
  const sheet = form("去投递");
  sheet.dialog.unsaved = "false";
  forms.note(sheet.field());
  assert.deepEqual(forms.titles(), []);

  const read = (path: string) => readFile(`src/desktop/renderer/src/${path}`, "utf8");
  assert.match(await read("app/ApplySheet.vue"), /class="apply-sheet" role="dialog" aria-modal="true" data-unsaved="false"/u);
  assert.match(await read("apply/ApplyDeliveryRules.vue"), /<form v-if="editing"[^>]* data-unsaved="true" :aria-label=/u);
});
