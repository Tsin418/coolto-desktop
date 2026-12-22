import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, loadComponent, mountSfc, registerSfc, reminderRecord, settle, stub, stubs,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationTrackerView", "ApplicationDetailShell", "ApplicationDetailPanel"]);

const listeners = new Set<() => void>();
let applications: any[] = [];
let reminders: any[] = [];
let listing: Promise<void> | undefined;
let transitionError: Error | undefined;
const detail = async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [...reminders] });
(globalThis as any).window = {
  coolto: {
    auth: { onSyncCompleted: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    } },
    applications: {
      list: async () => {
        const items = [...applications];
        await listing;
        return { items, nextCursor: null };
      },
      references: async () => ({ jds: [], resumes: [], files: [] }),
      prepareTransition: async (input: any) => {
        if (transitionError) throw transitionError;
        return { id: input.transition.toStatus };
      },
      executeProposal: async (status: string) => {
        applications = applications.map((item) => ({ ...item, status }));
        return applications[0];
      },
    },
    tracker: { overview: detail, detail, syncIssues: async () => [], retryPending: async () => undefined },
    agentTasks: { submissionReceipt: async () => undefined },
    calendar: { status: async () => ({ supported: false }), linkedInterviews: async () => [] },
  },
};

async function open(t: TestContext, context: Record<string, unknown> = {}) {
  applications = [applicationRecord("app-a", { status: "applied" })];
  reminders = [reminderRecord("r", { status: "scheduled" })];
  transitionError = undefined;
  listing = undefined;
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), { context });
  t.after(() => view.unmount());
  await settle();
  return view;
}
const writtenElsewhere = async () => {
  for (const listener of listeners) listener();
  await new Promise((resolve) => setTimeout(resolve, 400));
  await settle();
};
const shown = () => stub("ApplicationTrackerStage").filtered.map((item: any) => item.status);

test("what a reminder, an Agent or mail writes shows up in the open tracker", async (t) => {
  await open(t, { applicationId: "app-a" });
  applications = [applicationRecord("app-a", { status: "screening" })];
  reminders = [reminderRecord("r", { status: "delivered" })];
  await writtenElsewhere();
  assert.deepEqual(shown(), ["screening"]);
  assert.equal(stub("ApplicationTrackerStage").reminders[0].status, "delivered");
});

test("a list read before the user's own change does not bring the old status back", async (t) => {
  await open(t, { applicationId: "app-a" });
  let release = () => undefined as void;
  listing = new Promise((resolve) => { release = resolve; });
  await writtenElsewhere();
  stub("ApplicationTrackerStage").onTransition(applications[0], "screening");
  await settle();
  await stub("ApplicationTransitionDialog").onConfirm(null);
  await settle();
  release();
  await settle();
  assert.deepEqual(shown(), ["screening"]);
});

test("a refresh from elsewhere keeps the message of a failed save", async (t) => {
  const view = await open(t);
  transitionError = new Error("磁盘已满");
  stub("ApplicationTrackerStage").onTransition(applications[0], "screening");
  await settle();
  await stub("ApplicationTransitionDialog").onConfirm(null);
  await writtenElsewhere();
  assert.match(view.root.text, /磁盘已满/u);
});

test("closing the tracker stops listening", async () => {
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), {});
  await settle();
  assert.equal(listeners.size, 1);
  view.unmount();
  assert.equal(listeners.size, 0);
});

test("a clicked reminder opens the schedule, with or without an interview", async (t) => {
  await open(t, { applicationId: "app-a", interviewId: "" });
  assert.equal(stubs("ApplicationSchedulePanel").length, 1);
});

test("after a clicked reminder, another application opens with its overview again", async (t) => {
  await open(t, { applicationId: "app-a", interviewId: "" });
  stub("IconButton").onClick();
  await settle();
  stub("ApplicationTrackerStage").onOpen(applicationRecord("app-b"));
  await settle();
  assert.equal(stubs("ApplicationSchedulePanel").length, 0);
});

test("an application opened from elsewhere starts with its overview", async (t) => {
  await open(t, { applicationId: "app-a" });
  assert.equal(stubs("ApplicationSchedulePanel").length, 0);
});
