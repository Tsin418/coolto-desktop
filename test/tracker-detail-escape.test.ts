import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { reactive, ref } from "vue";

import { useTrackerDialogEscape } from
  "../src/desktop/renderer/src/tracker/use-tracker-dialog-escape.js";
import { mountComposable } from "./support/renderer-mount.js";
import {
  applicationRecord, fakePage, FakeNode, loadComponent, mountSfc, registerSfc, settle, stub,
  stubs,
} from "./support/tracker-sfc.js";

registerSfc([
  "ApplicationDetailShell", "ApplicationDetailPanel", "ApplicationStatusMenu",
  "NoteEditorDialog", "TrackerChildProposalDialog",
]);

const NOTE = {
  id: "note-1", interviewRoundId: null, noteType: "general", content: "Asked about on-call",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

async function openPanel(t: TestContext) {
  let root!: FakeNode;
  const page = fakePage(() => root);
  (globalThis as any).window = {
    ...page.window,
    coolto: {
      tracker: {
        detail: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
      },
      notes: {
        // The note was changed elsewhere since the editor was opened, so saving asks first.
        prepareUpdate: async () => ({
          id: "p-1", entityKind: "note", mutation: "update", preparedAt: "2026-12-02T02:00:00Z",
          applicationId: "app-a", current: { ...NOTE, updatedAt: "2026-12-03T00:00:00.000Z" },
        }),
      },
      agentTasks: { submissionReceipt: async () => undefined },
      calendar: { status: async () => ({ supported: false }) },
    },
  };
  const { defineComponent, h } = await import("vue");
  const Shell = await loadComponent("ApplicationDetailShell");
  const application = applicationRecord("app-a");
  let closed = 0;
  const view = mountSfc(defineComponent({
    setup: () => () => h(Shell, {
      application, references: { jds: [], resumes: [] }, onClose: () => { closed += 1; },
    }),
  }));
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  const button = (label: string) =>
    root.byTag("button").find((node) => node.text.includes(label))!;
  return {
    button, page, root, closed: () => closed,
    async click(label: string) {
      await button(label).props.onClick({ stopPropagation() { /* not needed here */ } });
      await settle();
    },
  };
}

async function stubRecords(root: FakeNode): Promise<void> {
  root.byTag("button").find((node) => node.text === "记录")!.props.onClick();
  await settle();
}

test("Escape closes the detail panel", async (t) => {
  const { closed, page } = await openPanel(t);
  await page.escape({ isComposing: true });
  assert.equal(closed(), 0, "cancelling an input-method candidate is not a close");
  await page.escape();
  assert.equal(closed(), 1);
});

test("Escape closes the open status menu before the panel", async (t) => {
  const { button, click, closed, page, root } = await openPanel(t);
  await click("推进状态");
  assert.equal(root.byClass("tracker-status-popover").length, 1);
  await page.escape();
  assert.equal(root.byClass("tracker-status-popover").length, 0);
  assert.equal(button("推进状态").focused, 1);
  assert.equal(closed(), 0);
  await page.escape();
  assert.equal(closed(), 1);
});

test("Escape leaves an unsaved note, its confirmation and the panel in the right order", async (t) => {
  const { click, closed, page, root } = await openPanel(t);
  await click("记录");
  stub("ApplicationRecordPanel").onAddNote();
  await settle();
  await page.escape();
  assert.equal(root.byTag("textarea").length, 0, "an untouched editor closes");
  assert.equal(closed(), 0, "and only the editor");

  stub("ApplicationRecordPanel").onEditNote(NOTE);
  await settle();
  page.touch();
  root.byTag("textarea")[0]!.type("Ask about on-call");
  await page.escape();
  assert.equal(root.byTag("textarea")[0]?.value, "Ask about on-call");

  root.byTag("form")[0]!.props.onSubmit({ preventDefault() { /* not a real form */ } });
  await settle();
  assert.equal(root.byClass("tracker-child-proposal").length, 1);
  await page.escape();
  assert.equal(root.byClass("tracker-child-proposal").length, 0, "back to the editor");
  assert.equal(root.byTag("textarea")[0]?.value, "Ask about on-call");
  assert.equal(closed(), 0);
});

test("Escape closes the editor of a note that was only looked at", async (t) => {
  const { closed, page, root } = await openPanel(t);
  await stubRecords(root);
  stub("ApplicationRecordPanel").onEditNote(NOTE);
  await settle();
  assert.equal(root.byTag("textarea")[0]?.value, "Asked about on-call");
  await page.escape();
  assert.equal(root.byTag("textarea").length, 0, "the text it opened with is not input");
  assert.equal(closed(), 0);
});

test("Escape leaves an untouched edit form, and never drops unsaved edits", async (t) => {
  const { click, closed, page } = await openPanel(t);
  await click("编辑信息");
  await page.escape();
  assert.equal(stubs("ApplicationEditorFields").length, 0, "back to the details");
  assert.equal(closed(), 0);

  await click("编辑信息");
  const fields = stub("ApplicationEditorFields");
  fields["onUpdate:modelValue"]({ ...fields.modelValue, companyName: "Renamed" });
  await click("日程");
  await page.escape();
  assert.equal(stub("ApplicationEditorFields").modelValue.companyName, "Renamed",
    "the hidden edits are shown again");
  await page.escape();
  assert.equal(stub("ApplicationEditorFields").modelValue.companyName, "Renamed");
  assert.equal(closed(), 0);
});

test("Escape steps back through the tracker's own dialogs, but not while one saves", async (t) => {
  const root = new FakeNode("#root");
  const dialog = new FakeNode("section");
  dialog.props["aria-modal"] = "true";
  const keys = fakePage(() => root);
  (globalThis as any).window = keys.window;
  const page = {
    tracker: { busy: ref(false) }, createOpen: ref(false), createProposal: ref<unknown>(),
    correctionProposal: ref<unknown>(), transitionApplication: ref<unknown>(),
    transitionTarget: ref<unknown>(), deleteTarget: ref<unknown>(),
  };
  const recovery = { open: ref(false), busy: ref(false), proposal: ref<unknown>() };
  const mounted = mountComposable(() =>
    useTrackerDialogEscape(page as any, recovery as any));
  t.after(() => mounted.unmount());
  const state = reactive({ ...page, recovery });
  root.children = [dialog];

  state.createOpen = true;
  await settle();
  state.createProposal = {};
  await settle();
  page.tracker.busy.value = true;
  await keys.escape();
  assert.ok(state.createProposal, "a save in progress is not left");
  page.tracker.busy.value = false;
  await keys.escape();
  assert.deepEqual([state.createProposal, state.createOpen], [undefined, true]);
  await keys.escape();
  assert.equal(state.createOpen, false);

  for (const open of [
    [page.correctionProposal], [page.deleteTarget], [page.transitionApplication, page.transitionTarget],
  ]) {
    for (const value of open) value.value = {};
    await settle();
    await keys.escape();
    for (const value of open) assert.equal(value.value, undefined);
  }
  recovery.open.value = true;
  await settle();
  recovery.proposal.value = {};
  await settle();
  await keys.escape();
  assert.deepEqual([recovery.proposal.value, recovery.open.value], [undefined, true]);
  await keys.escape();
  assert.equal(recovery.open.value, false);
});
