import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, loadComponent, mountSfc, registerSfc, settle, stub, stubs,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationTrackerView", "ApplicationDetailShell", "ApplicationDetailPanel"]);

// The host: a store of one application, whose update replaces every field it is given.
let stored: any;
const proposals = new Map<string, () => void>();
const propose = (apply: () => void) => {
  const id = `p-${proposals.size}`;
  proposals.set(id, () => { apply(); stored = { ...stored, updatedAt: new Date().toISOString() }; });
  return { id };
};
const empty = async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] });
(globalThis as any).window = {
  coolto: {
    auth: { onSyncCompleted: () => () => undefined },
    applications: {
      list: async () => ({ items: [structuredClone(stored)], nextCursor: null }),
      references: async () => ({ jds: [], resumes: [] }),
      get: async () => structuredClone(stored),
      prepareUpdate: async ({ changes }: any) => propose(() => { stored = { ...stored, ...changes }; }),
      prepareTransition: async ({ transition }: any) =>
        propose(() => { stored = { ...stored, status: transition.toStatus }; }),
      executeProposal: async (id: string) => { proposals.get(id)!(); return structuredClone(stored); },
    },
    tracker: { overview: empty, detail: empty, syncIssues: async () => [], retryPending: async () => undefined },
    agentTasks: { submissionReceipt: async () => undefined },
    calendar: { status: async () => ({ supported: false }) },
  },
};

async function openEditor(t: TestContext, over: Record<string, unknown> = {}) {
  stored = applicationRecord("app-a", {
    companyName: "Acme", status: "screening", appliedAt: "2026-12-02T02:00:30.500Z", ...over,
  });
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), { context: { applicationId: "app-a" } });
  t.after(() => view.unmount());
  await settle();
  const button = (text: string) =>
    view.root.byTag("button").find((node) => node.text.includes(text))!.props.onClick();
  button("编辑信息");
  await settle();
  return {
    root: view.root, button,
    form: () => stub("ApplicationEditorFields").modelValue,
    editing: () => stubs("ApplicationEditorFields").length === 1,
    error: () => view.root.byClass("tracker-detail-error").map((node) => node.text).join(),
    save: async () => {
      view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
      await settle();
    },
  };
}

test("saving an old form keeps what mail processing wrote in the meantime", async (t) => {
  const editor = await openEditor(t, { pendingConfirmation: true });
  // A rejection mail is applied in the background while the form is open.
  stored = { ...stored, status: "rejected", rejectionReason: "Position closed", updatedAt: "2026-12-20T00:00:00.000Z" };
  editor.form().companyBusiness = "Rockets";
  await editor.save();
  assert.equal(editor.error(), "");
  assert.equal(stored.companyBusiness, "Rockets");
  assert.equal(stored.rejectionReason, "Position closed", "the rejection reason was erased");
  assert.equal(stored.pendingConfirmation, true, "a field the form does not show was reset");
  assert.equal(stored.appliedAt, "2026-12-02T02:00:30.500Z");
  assert.equal(editor.editing(), false);
  assert.equal(stub("ApplicationStatusMenu").status, "rejected");
});

test("a field changed on both sides stops the save once and keeps the typed text", async (t) => {
  const editor = await openEditor(t);
  stored = { ...stored, rejectionReason: "From the mail", updatedAt: "2026-12-20T00:00:00.000Z" };
  editor.form().rejectionReason = "Typed by me";
  await editor.save();
  assert.match(editor.error(), /投递记录已变化/u);
  assert.equal(stored.rejectionReason, "From the mail");
  assert.equal(editor.editing(), true);
  assert.equal(editor.form().rejectionReason, "Typed by me");
  await editor.save();
  assert.equal(stored.rejectionReason, "Typed by me", "a second save is the user's decision");
  assert.equal(editor.editing(), false);
});

test("unsaved edits survive a status change and a refresh of the same record", async (t) => {
  const editor = await openEditor(t);
  editor.form().companyCulture = "Remote first";
  stub("ApplicationStatusMenu").onSelect("interviewing");
  await settle();
  await stub("ApplicationTransitionDialog").onConfirm(null);
  await settle();
  assert.equal(stub("ApplicationStatusMenu").status, "interviewing");
  assert.equal(editor.editing(), true, "the half-filled form was closed");
  await editor.root.byClass("tracker-refresh-button")[0]!.props.onClick();
  await settle();
  assert.equal(editor.form().companyCulture, "Remote first");
  await editor.save();
  assert.equal(stored.companyCulture, "Remote first");
  assert.equal(stored.status, "interviewing");
  assert.equal(editor.editing(), false);
});

test("canceled edits are gone when the form is opened again", async (t) => {
  const editor = await openEditor(t);
  editor.form().companyName = "Typo Inc";
  editor.button("取消");
  await settle();
  editor.button("编辑信息");
  await settle();
  assert.equal(editor.form().companyName, "Acme");
});
