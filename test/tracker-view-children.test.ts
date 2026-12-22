import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, reminderRecord,
  settle, stub, stubs,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationTrackerView", "ApplicationTrackerStage", "ApplicationCalendarView"]);

const DAY = 86_400_000;
const host = { applications: [] as any[], interviews: [] as any[], reminders: [] as any[], events: [] as any[] };
let overviewReads = 0;
let pendingOverview: Promise<void> | undefined;
let overviewError: Error | undefined;
(globalThis as any).window = {
  coolto: {
    auth: { onSyncCompleted: () => () => undefined },
    applications: {
      list: async () => ({ items: [...host.applications], nextCursor: null }),
      references: async () => ({ jds: [], resumes: [] }),
      prepareDelete: async (id: string) => ({ id: `delete:${id}` }),
      prepareTransition: async (input: any) =>
        ({ id: `transition:${input.applicationId}:${input.transition.toStatus}` }),
      executeProposal: async (proposalId: string) => {
        const [kind, id, status] = proposalId.split(":");
        if (kind === "delete") {
          // The host deletes the Application's children with it (application-delete-cascade.ts).
          host.applications = host.applications.filter((item) => item.id !== id);
          host.reminders = host.reminders.filter((item) => item.applicationId !== id);
          return { id, entityVersion: 1, deletedAt: new Date().toISOString(), syncStatus: "pending" };
        }
        host.events.push({ id: `event-${host.events.length}`, applicationId: id });
        const next = { ...host.applications.find((item) => item.id === id), status };
        host.applications = host.applications.map((item) => item.id === id ? next : item);
        return next;
      },
    },
    tracker: {
      overview: async () => {
        overviewReads += 1;
        if (overviewError) throw overviewError;
        const value = { statusEvents: [...host.events], interviews: [...host.interviews],
          notes: [], reminders: [...host.reminders] };
        await pendingOverview;
        return value;
      },
      syncIssues: async () => [],
      retryPending: async () => undefined,
    },
  },
};

const now = Date.now();
const at = (offset: number) => new Date(now + offset).toISOString();

async function open(t: TestContext, context: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  host.applications = [
    applicationRecord("app-a", { companyName: "Alpha", jdId: "jd-1", appliedAt: at(0) }),
    applicationRecord("app-b", { companyName: "Beta", jdId: "jd-2", appliedAt: at(0) }),
  ];
  host.interviews = [];
  host.events = [];
  host.reminders = [
    reminderRecord("r-a", { applicationId: "app-a", title: "Alpha HR call", remindAt: at(0) }),
    reminderRecord("r-b", { applicationId: "app-b", title: "Beta salary call", remindAt: at(0) }),
  ];
  const { shallowRef, defineComponent, h } = await import("vue");
  const View = await loadComponent("ApplicationTrackerView");
  const current = shallowRef(context);
  const view = mountSfc(defineComponent({
    setup: () => () => h(View, { context: current.value, ...props }),
  }));
  t.after(() => view.unmount());
  await settle();
  return { ...view, context: current };
}

const calendarReminders = (root: any): string[] => root.byClass("reminder")
  .flatMap((node: any) => node.byTag("span").map((span: any) => span.text));

async function showCalendar(): Promise<void> {
  stub("ApplicationViewSwitcher")["onUpdate:modelValue"]("calendar");
  await settle();
}

test("a Tracker opened for one JD shows only that JD's reminders on its calendar", async (t) => {
  const view = await open(t, { asset: { kind: "jd", id: "jd-1", title: "JD 1" } });
  await showCalendar();
  assert.deepEqual(calendarReminders(view.root), ["Alpha HR call"]);
});

test("the full calendar still lists every application's reminders", async (t) => {
  const view = await open(t);
  await showCalendar();
  assert.deepEqual(calendarReminders(view.root).sort(), ["Alpha HR call", "Beta salary call"]);
});

test("the calendar opens on this month when only an interview or reminder falls in it", async (t) => {
  const view = await open(t);
  const old = at(-70 * DAY);
  host.applications = host.applications.map((item) => ({ ...item, appliedAt: old }));
  await view.root.byClass("tracker-refresh-button")[0]!.props.onClick();
  await settle();
  await showCalendar();
  assert.equal(calendarReminders(view.root).length, 2);
});

test("a canceled interview or reminder is not on the calendar", async (t) => {
  const view = await open(t);
  host.interviews = [
    interviewRecord("iv-1", { roundNumber: 1, scheduledAt: at(0), status: "canceled" }),
    interviewRecord("iv-2", { roundNumber: 2, scheduledAt: at(0) }),
    interviewRecord("iv-3", { roundNumber: 3, scheduledAt: at(0), status: "completed" }),
  ];
  host.reminders = [reminderRecord("r-1", { remindAt: at(0), status: "canceled" })];
  await view.root.byClass("tracker-refresh-button")[0]!.props.onClick();
  await settle();
  await showCalendar();
  assert.deepEqual(calendarReminders(view.root), []);
  assert.deepEqual(view.root.byClass("interview").map((node: any) => node.byTag("span")[0].text),
    ["Alpha · 第 2 轮面试", "Alpha · 第 3 轮面试"]);
});

test("a schedule that could not be read is reported, and retry reads it again", async (t) => {
  overviewError = new Error("db busy");
  t.after(() => { overviewError = undefined; });
  const view = await open(t);
  const banner = () => view.root.byClass("tracker-error-banner").map((node: any) => node.text).join();
  assert.match(banner(), /db busy/u, "the board looked as if nothing was scheduled");
  overviewError = undefined;
  await view.root.byClass("tracker-error-banner")[0]!.byTag("button")[0]!.props.onClick();
  await settle();
  assert.equal(banner(), "");
  await showCalendar();
  assert.equal(calendarReminders(view.root).length, 2);
});

test("deleting an application takes its reminders off the calendar", async (t) => {
  const view = await open(t, { applicationId: "app-a" });
  assert.deepEqual(calendarReminders(view.root).sort(), ["Alpha HR call", "Beta salary call"]);
  stub("ApplicationDetailShell").onDelete();
  await settle();
  await stub("ApplicationDeleteDialog").onConfirm();
  await settle();
  assert.deepEqual(calendarReminders(view.root), ["Beta salary call"]);
});

test("a status change is counted by the timeline at once", async (t) => {
  const view = await open(t, { applicationId: "app-b" });
  stub("ApplicationDetailShell").onTransition("offer");
  await settle();
  await stub("ApplicationTransitionDialog").onConfirm(null);
  await settle();
  stub("ApplicationViewSwitcher")["onUpdate:modelValue"]("timeline");
  await settle();
  assert.deepEqual(stub("ApplicationTimelineView").events.map((item: any) => item.applicationId), ["app-b"]);
});

test("a slow read of the schedule does not undo a newer one", async (t) => {
  const view = await open(t, { applicationId: "app-a" });
  let release!: () => void;
  pendingOverview = new Promise<void>((resolve) => { release = resolve; });
  const reads = overviewReads;
  stub("ApplicationDetailShell").onChildrenChanged();
  await settle();
  assert.equal(overviewReads, reads + 1);
  pendingOverview = undefined;
  host.reminders.push(reminderRecord("r-new", { title: "Just added", remindAt: at(0) }));
  stub("ApplicationDetailShell").onChildrenChanged();
  await settle();
  assert.equal(calendarReminders(view.root).length, 3);
  release();
  await settle();
  assert.ok(calendarReminders(view.root).includes("Just added"));
});

test("opening the same application from the system calendar again reopens it after a close", async (t) => {
  const view = await open(t, { applicationId: "app-a", interviewId: "iv-1" });
  assert.equal(stub("ApplicationDetailShell").application.id, "app-a");
  stub("ApplicationDetailShell").onClose();
  await settle();
  assert.equal(stubs("ApplicationDetailShell").length, 0);
  view.context.value = { applicationId: "app-a", interviewId: "iv-1" };
  await settle();
  assert.equal(stubs("ApplicationDetailShell").length, 1, "the second request was ignored");
});

test("a system calendar link to a deleted application leaves the open one alone", async (t) => {
  const view = await open(t, { applicationId: "app-a" });
  view.context.value = { applicationId: "app-gone", interviewId: "iv-9" };
  await settle();
  assert.equal(stubs("ApplicationDetailShell")[0]?.application.id, "app-a");
});

test("a loop being set up for one application is not started for the next one shown", async (t) => {
  const view = await open(t, { applicationId: "app-a" }, { conversationId: "c-1" });
  const interview = interviewRecord("iv-a", { applicationId: "app-a" });
  stub("ApplicationDetailShell").onStartLoop("briefing", [interview]);
  await settle();
  view.context.value = { applicationId: "app-b" };
  await settle();
  assert.equal(stub("ApplicationDetailShell").application.id, "app-b");
  const dialog = stub("ApplicationLoopDialog");
  assert.equal(dialog.application.id, "app-a", "Alpha's interviews were offered to Beta's loop");
  assert.deepEqual(dialog.interviews, [interview]);
});
