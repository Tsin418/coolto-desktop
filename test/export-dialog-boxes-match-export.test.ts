import assert from "node:assert/strict";
import test from "node:test";

import { FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["DataExportDialog"]);
// A box reports a click through `change`, and the dialog focuses its first field.
const onChange = new WeakMap<FakeNode, (event: unknown) => void>();
const listen = FakeNode.prototype.addEventListener;
FakeNode.prototype.addEventListener = function (name, listener) {
  if (name === "change") onChange.set(this, listener);
  listen.call(this, name, listener);
};
(FakeNode.prototype as any).querySelector = function (this: FakeNode, selector: string) {
  return this.querySelectorAll(selector)[0] ?? null;
};
const DataExportDialog = await loadComponent("DataExportDialog");
const real = globalThis.FormData;
test.after(() => { globalThis.FormData = real; });

const PASSPHRASE = "export passphrase for a test";
const OPTIONS = ["includeConversations", "includeDrafts", "includeFiles", "includeTasks"] as const;

/** The dialog with a form that behaves like a browser's: reset() empties fields and boxes. */
function open(exportData: (options: Record<string, unknown>) => Promise<unknown>) {
  const { root, unmount } = mountSfc(DataExportDialog, { api: { privacy: { exportData } } });
  const form = root.byTag("form")[0] as FakeNode & Record<string, unknown>;
  const inputs = root.byTag("input") as Array<FakeNode & { checked?: boolean }>;
  const boxes = inputs.filter((input) => input.props.type === "checkbox");
  const passwords = inputs.filter((input) => input.props.type === "password");
  form.reset = () => {
    for (const box of boxes) box.checked = false;
    for (const field of passwords) field.value = "";
  };
  globalThis.FormData = class {
    public get(name: string) { return passwords.find((field) => field.props.name === name)!.value; }
  } as never;
  const submit = async () => {
    for (const field of passwords) field.value = PASSPHRASE;
    form.props.onSubmit({ preventDefault() {}, target: form });
    await settle();
  };
  const toggle = async (index: number) => {
    boxes[index]!.checked = !boxes[index]!.checked;
    onChange.get(boxes[index]!)!({ target: boxes[index] });
    await settle();
  };
  return { root, unmount, boxes, passwords, submit, toggle };
}

test("a second export from the open dialog holds what its boxes show", async () => {
  const sent: Array<Record<string, unknown>> = [];
  // Cancelled in the save window, so the form stays for another try.
  const dialog = open(async (options) => { sent.push(options); return { status: "cancelled", fileName: null }; });
  await dialog.toggle(0);
  const shown = () => dialog.boxes.map((box) => box.checked === true);
  // A backup leaves out nothing that can be restored, unless the user says so.
  assert.deepEqual(shown(), [false, true, true, false]);
  await dialog.submit();
  const second = shown();
  await dialog.submit();
  assert.equal(sent.length, 2);
  assert.deepEqual(OPTIONS.map((name) => sent[0]![name]), [false, true, true, false]);
  assert.deepEqual(OPTIONS.map((name) => sent[1]![name]), second, "the file and the boxes agree");
  dialog.unmount();
});

test("the same holds after an export that failed, and with every box in use", async () => {
  const sent: Array<Record<string, unknown>> = [];
  const dialog = open(async (options) => { sent.push(options); throw new Error("disk full"); });
  await dialog.toggle(0);
  await dialog.toggle(2);
  await dialog.submit();
  const second = dialog.boxes.map((box) => box.checked === true);
  await dialog.submit();
  assert.deepEqual(OPTIONS.map((name) => sent[1]![name]), second);
  dialog.unmount();
});

test("both passphrase fields are empty as soon as the export starts", async () => {
  let during: string[] | undefined;
  const dialog = open(async () => {
    during = dialog.passwords.map((field) => field.value);
    return { fileName: null };
  });
  await dialog.submit();
  assert.deepEqual(during, ["", ""]);
  dialog.unmount();
});

test("once the file is written only the result and one button to finish are left", async () => {
  const dialog = open(async () => ({ fileName: "coolto-export.json" }));
  await dialog.submit();
  assert.deepEqual(dialog.root.byTag("input"), []);
  assert.deepEqual(dialog.root.byTag("form"), []);
  assert.match(dialog.root.textContent, /coolto-export\.json/u);
  // The cross in the header stays beside it.
  assert.deepEqual(dialog.root.byTag("button").map((button) => button.textContent.trim()).filter(Boolean), ["完成"]);
  dialog.unmount();
});
