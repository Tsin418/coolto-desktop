import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle, stub, stubs,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationDetailShell"]);

const details: Record<string, any> = {};
const prepared: any[] = [];
let executeError: Error | undefined;
let calendarAnswer: Promise<any> = Promise.resolve({ message: "" });
const calendarCalls: any[] = [];
const childApi = (entityKind: string) => ({
  prepareCreate: async (input: any) => {
    prepared.push(input);
    return { id: "p-1", entityKind, mutation: "create", applicationId: input.applicationId };
  },
  executeProposal: async () => { if (executeError) throw executeError; },
});
(globalThis as any).window = {
  coolto: {
    tracker: { detail: async (id: string) => structuredClone(details[id]) },
    interviews: childApi("interview"),
    notes: childApi("note"),
    reminders: childApi("reminder"),
    agentTasks: { submissionReceipt: async () => undefined },
    calendar: {
      status: async () => ({ supported: true }),
      requestAccess: async () => undefined,
      syncInterview: async (input: any) => { calendarCalls.push(input); return calendarAnswer; },
    },
  },
};

async function openShell(t: TestContext) {
  prepared.length = 0;
  calendarCalls.length = 0;
  executeError = undefined;
  for (const id of ["app-a", "app-b"]) {
    details[id] = {
      statusEvents: [], notes: [], reminders: [],
      interviews: [interviewRecord(`iv-${id}`, { applicationId: id })],
    };
  }
  const { defineComponent, h, shallowRef } = await import("vue");
  const Shell = await loadComponent("ApplicationDetailShell");
  const application = shallowRef<any>(applicationRecord("app-a"));
  const view = mountSfc(defineComponent({
    setup: () => () => h(Shell, { application: application.value, references: { jds: [], resumes: [] } }),
  }));
  t.after(() => view.unmount());
  await settle();
  return application;
}

for (const [kind, dialog, open] of [
  ["note", "NoteEditorDialog", "onAddNote"],
  ["interview", "InterviewEditorDialog", "onAddInterview"],
  ["reminder", "ReminderEditorDialog", "onAddReminder"],
] as const) {
  test(`a ${kind} started for one application is filed there after the panel moves on`, async (t) => {
    const application = await openShell(t);
    stub("ApplicationDetailPanel")[open]();
    await settle();
    application.value = applicationRecord("app-b");
    await settle();

    const editor = stub(dialog);
    if (kind !== "interview") {
      assert.deepEqual(editor.interviews.map((item: any) => item.id), ["iv-app-a"],
        "the other application's interviews were offered");
    }
    await editor.onReview({ title: "Ask about on-call", status: "scheduled" });
    await settle();
    assert.deepEqual(prepared.map((item) => item.applicationId), ["app-a"]);
  });
}

test("an editor opened after the panel moved on belongs to the application on screen", async (t) => {
  const application = await openShell(t);
  application.value = applicationRecord("app-b");
  await settle();
  stub("ApplicationDetailPanel").onAddNote();
  await settle();
  assert.deepEqual(stub("NoteEditorDialog").interviews.map((item: any) => item.id), ["iv-app-b"]);
  await stub("NoteEditorDialog").onReview({ noteType: "general", content: "x" });
  assert.deepEqual(prepared.map((item) => item.applicationId), ["app-b"]);
});

test("a status change shows in the open panel's history without a reopen", async (t) => {
  const application = await openShell(t);
  const loading: boolean[] = [];
  const panel = stub("ApplicationDetailPanel");
  assert.equal(panel.detail.statusEvents.length, 0);
  details["app-a"].statusEvents.push({ id: "ev-1", applicationId: "app-a" });
  application.value = applicationRecord("app-a", { status: "offer" });
  await settle(1);
  loading.push(panel.detailLoading);
  await settle();
  assert.deepEqual(panel.detail.statusEvents.map((item: any) => item.id), ["ev-1"]);
  assert.deepEqual(loading, [false], "the schedule is not blanked while it is read again");
});

test("going back from the confirmation, or a refused save, returns to what was typed", async (t) => {
  await openShell(t);
  stub("ApplicationDetailPanel").onAddInterview();
  await settle();
  const editor = stub("InterviewEditorDialog");
  await editor.onReview({ roundNumber: 1 });
  await settle();
  stub("TrackerChildProposalDialog").onClose();
  await settle();
  assert.deepEqual(stubs("InterviewEditorDialog"), [editor], "the same, still filled editor");
  assert.equal(stubs("TrackerChildProposalDialog").length, 0);

  // The host refuses a round number that is already taken only when it saves.
  executeError = new Error("第 1 轮面试已存在");
  await editor.onReview({ roundNumber: 1 });
  await settle();
  await stub("TrackerChildProposalDialog").onConfirm();
  await settle();
  assert.equal(stub("TrackerChildProposalDialog").error, "第 1 轮面试已存在");
  stub("TrackerChildProposalDialog").onClose();
  await settle();
  assert.deepEqual(stubs("InterviewEditorDialog"), [editor]);

  executeError = undefined;
  await editor.onReview({ roundNumber: 2 });
  await settle();
  await stub("TrackerChildProposalDialog").onConfirm();
  await settle();
  assert.equal(stubs("InterviewEditorDialog").length, 0, "a saved editor closes");
  assert.equal(stubs("TrackerChildProposalDialog").length, 0);
});

test("a late calendar sync answer is not shown under another application", async (t) => {
  const application = await openShell(t);
  let answer!: (value: any) => void;
  calendarAnswer = new Promise((resolve) => { answer = resolve; });
  const done = stub("ApplicationDetailPanel").onSyncInterview(interviewRecord("iv-app-a"));
  application.value = applicationRecord("app-b");
  await settle();
  calendarAnswer = Promise.resolve({ outcome: "synced", message: "已同步 Alpha" });
  answer({ outcome: "permission_required", requiredAccess: "full", message: "" });
  await done;
  await settle();
  assert.deepEqual(calendarCalls.map((item) => item.applicationId), ["app-a", "app-a"]);
  assert.equal(stub("ApplicationDetailPanel").calendarMessage, undefined);
});
