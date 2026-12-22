import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { mountComposable, settle } from "./support/renderer-mount.js";

const calls: string[] = [];
let quitBlocked: (() => void) | undefined;
let prepareFails = false;
let saveFails = false;
const page = Object.assign(new EventTarget(), {
  coolto: {
    window: {
      onQuitBlocked: (listener: () => void) => { quitBlocked = listener; return () => { quitBlocked = undefined; }; },
      quit: async () => { calls.push("quit"); },
    },
    experiences: {
      prepareCreate: async () => {
        calls.push("prepare");
        if (prepareFails) throw new Error("Error invoking remote method 'experiences:prepare-create': Error: 标题不能为空");
        return { id: "p-1", kind: "create", current: null, next: {} };
      },
      executeProposal: async () => {
        calls.push("execute");
        if (saveFails) throw new Error("经历已变化，请重新检查后再确认");
        return { experience: { id: "e-1" }, removedLocal: false };
      },
    },
  },
});
(globalThis as any).window = page;

const maintenanceModule = "../src/desktop/renderer/src/experiences/use-experience-maintenance.js";
const { useExperienceMaintenance } = await import(maintenanceModule) as {
  useExperienceMaintenance(applied: () => Promise<void>): any;
};

beforeEach(() => { calls.length = 0; prepareFails = false; saveFails = false; });

function openForm() {
  const { result, unmount } = mountComposable<any>(() =>
    useExperienceMaintenance(async () => { calls.push("applied"); }));
  result.startCreate();
  result.dirty.value = true;
  /** The form's own submit button: valid input goes to the change review. */
  const submit = async () => { void result.review(result.initialDraft.value); return true; };
  return { form: result, submit, unmount };
}

const blocked = () => {
  const event = new Event("beforeunload", { cancelable: true });
  page.dispatchEvent(event);
  return event.defaultPrevented;
};

test("save goes through the change review and leaves once it is confirmed", async () => {
  const { form, submit, unmount } = openForm();
  let left: boolean | undefined;
  void form.confirmLeave().then((value: boolean) => { left = value; });
  assert.equal(form.unsaved.asking.value, "leave");
  void form.unsaved.answer("save", submit);
  await settle(); await settle();
  assert.equal(form.unsaved.asking.value, undefined);
  assert.equal(form.proposal.value.id, "p-1", "nothing is written without the review");
  assert.equal(left, undefined);
  await form.executeProposal();
  await settle();
  assert.equal(left, true);
  assert.deepEqual(calls, ["prepare", "execute", "applied"]);
  unmount();
});

test("save that cannot go on keeps the form: invalid input, a refused or a cancelled review", async () => {
  const cases = [
    async (form: any) => form.unsaved.answer("save", async () => false),
    async (form: any, submit: () => Promise<boolean>) => { prepareFails = true; await form.unsaved.answer("save", submit); },
    async (form: any, submit: () => Promise<boolean>) => {
      prepareFails = false;
      await form.unsaved.answer("save", submit);
      await settle();
      form.closeProposal();
    },
  ];
  for (const run of cases) {
    const { form, submit, unmount } = openForm();
    const leaving = form.confirmLeave();
    await run(form, submit);
    assert.equal(await leaving, false);
    assert.equal(form.editorMode.value, "create");
    assert.equal(form.dirty.value, true);
    unmount();
  }
});

test("a failed write keeps the review open and can be confirmed again", async () => {
  const { form, submit, unmount } = openForm();
  let left: boolean | undefined;
  void form.confirmLeave().then((value: boolean) => { left = value; });
  await form.unsaved.answer("save", submit);
  await settle();
  saveFails = true;
  await form.executeProposal();
  await settle();
  assert.equal(left, undefined);
  assert.match(form.error.value, /经历已变化/u);
  saveFails = false;
  await form.executeProposal();
  await settle();
  assert.equal(left, true);
  unmount();
});

test("quitting with unsaved changes asks why it did not quit, then quits", async () => {
  for (const choice of ["discard", "save"] as const) {
    calls.length = 0;
    const { form, submit, unmount } = openForm();
    assert.equal(blocked(), true, "the edit is not lost");
    quitBlocked!();
    assert.equal(form.unsaved.asking.value, "quit");
    await form.unsaved.answer(choice, submit);
    await settle();
    if (choice === "save") await form.executeProposal();
    await settle();
    assert.equal(calls.at(-1), "quit");
    assert.equal(form.dirty.value, false);
    assert.equal(blocked(), false, "the second attempt must not be stopped again");
    unmount();
  }
});

test("staying keeps the app open and the next quit asks again", async () => {
  const { form, submit, unmount } = openForm();
  quitBlocked!();
  await form.unsaved.answer("stay", submit);
  await settle();
  assert.deepEqual(calls, []);
  quitBlocked!();
  assert.equal(form.unsaved.asking.value, "quit");
  unmount();
  assert.equal(quitBlocked, undefined);
});

test("a form without changes asks nothing", async () => {
  const { form, unmount } = openForm();
  form.dirty.value = false;
  assert.equal(blocked(), false);
  assert.equal(await form.confirmLeave(), true);
  assert.equal(form.unsaved.asking.value, undefined);
  unmount();
});
