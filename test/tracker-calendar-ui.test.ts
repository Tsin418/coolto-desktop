import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle, stub,
} from "./support/tracker-sfc.js";

registerSfc([
  "InterviewItem", "ApplicationTrackerDialogs",
  "ApplicationTrackerView", "ApplicationDeleteDialog", "ApplicationDetailShell",
  "ApplicationSchedulePanel", "InterviewCalendarMenu", "TrackerChildProposalDialog", "CalendarSettings",
  "CalendarEventRemovalField",
]);

const calls: Array<[string, any]> = [];
let linked: string[] = [];
let released = { removed: 0, kept: 0 };
let saved: any = { outcome: "saved" };
let supported = false;
const interview = interviewRecord("iv-1", { applicationId: "app-a", locationOrLink: "上海市静安区 1 号" });
const calendar = {
  status: async () => ({ supported, authorization: supported ? "write_only" : "unavailable",
    canCreate: supported, canModify: false, message: "这台电脑不支持系统日历" }),
  linkedInterviews: async (id: string) => { calls.push(["linked", id]); return linked; },
  releaseDeleted: async (input: any) => { calls.push(["release", input]); return released; },
  saveInterviewFile: async (input: any) => {
    calls.push(["save", input]);
    if (saved instanceof Error) throw saved;
    return saved;
  },
  openInterviewFile: async (input: any) => { calls.push(["open", input]); },
  syncInterview: async (input: any) => { calls.push(["sync", input]); return { outcome: "created", message: "面试已添加到系统日历" }; },
};
(globalThis as any).window = {
  coolto: {
    data: { onChanged: () => () => undefined },
    platform: "win32",
    applications: {
      list: async () => ({ items: [applicationRecord("app-a")], nextCursor: null }),
      references: async () => ({ jds: [], resumes: [], files: [] }),
      prepareDelete: async (id: string) => ({ id }),
      executeProposal: async (id: string) => {
        calls.push(["deleted", id]);
        return { id, entityVersion: 1, deletedAt: "2026-12-22T00:00:00.000Z", syncStatus: "pending" };
      },
    },
    tracker: {
      overview: async () => ({ statusEvents: [], interviews: [interview], notes: [], reminders: [] }),
      detail: async () => ({ statusEvents: [], interviews: [interview], notes: [], reminders: [] }),
      syncIssues: async () => [],
    },
    interviews: {
      prepareDelete: async (id: string) => ({ id: "p", entityKind: "interview", mutation: "delete",
        applicationId: "app-a", current: interview, next: null, preparedAt: "2026-12-22T00:00:00.000Z" }),
      executeProposal: async () => { calls.push(["deleted", "iv-1"]); },
    },
    agentTasks: { submissionReceipt: async () => undefined },
    calendar,
  },
};

function reset(t: TestContext, view: { unmount(): void }) {
  t.after(() => { view.unmount(); linked = []; released = { removed: 0, kept: 0 }; supported = false; });
}
const byText = (root: any, text: string) =>
  root.byTag("button").find((node: any) => node.text === text);

async function openTracker(t: TestContext) {
  calls.length = 0;
  const view = mountSfc(await loadComponent("ApplicationTrackerView"), { context: { applicationId: "app-a" } });
  reset(t, view);
  await settle();
  return view;
}

async function shell(t: TestContext) {
  calls.length = 0;
  const view = mountSfc(await loadComponent("ApplicationDetailShell"), {
    application: applicationRecord("app-a", { companyName: "星河科技", roleName: "后端开发" }),
    references: { jds: [], resumes: [] },
  });
  reset(t, view);
  await settle();
  return view;
}

test("deleting an interview offers to remove its system calendar event", async (t) => {
  linked = ["iv-1"];
  const view = await shell(t);
  await stub("ApplicationDetailPanel").onRemoveChild("interview", "iv-1");
  await settle();
  assert.match(view.root.text, /同时删除系统日历里的事件/u);
  const box = view.root.byTag("input").find((node) => node.props.type === "checkbox")!;
  assert.equal(box.props.checked, true, "removing it is the default");
  await byText(view.root, "确认删除").props.onClick();
  await settle();
  assert.deepEqual(calls.slice(-2), [
    ["deleted", "iv-1"], ["release", { applicationId: "app-a", removeEvents: true }],
  ]);
});

test("the calendar event can be kept, and one that stays behind is said out loud", async (t) => {
  linked = ["iv-1"];
  released = { removed: 0, kept: 1 };
  const view = await shell(t);
  const remove = async (keep: boolean) => {
    await stub("ApplicationDetailPanel").onRemoveChild("interview", "iv-1");
    await settle();
    if (keep) view.root.byTag("input").find((node) => node.props.type === "checkbox")!
      .props.onChange({ target: { checked: false } });
    await settle();
    await byText(view.root, "确认删除").props.onClick();
    await settle();
  };
  await remove(true);
  assert.deepEqual(calls.at(-1), ["release", { applicationId: "app-a", removeEvents: false }]);
  assert.equal(stub("ApplicationDetailPanel").calendarMessage, undefined);
  await remove(false);
  assert.match(stub("ApplicationDetailPanel").calendarMessage, /手动删除/u);
});

test("an interview without a system calendar event asks nothing about it", async (t) => {
  const view = await shell(t);
  await stub("ApplicationDetailPanel").onRemoveChild("interview", "iv-1");
  await settle();
  assert.equal(view.root.byTag("input").length, 0);
  assert.match(view.root.text, /用日历文件添加/u);
  assert.match(view.root.text, /第 1 轮/u, "the confirmation shows what is deleted");
});

test("an interview is offered as a calendar file where there is no system calendar", async (t) => {
  await shell(t);
  assert.equal(stub("ApplicationDetailPanel").calendarSupported, false);
  await stub("ApplicationDetailPanel").onCalendarFile("save", interview);
  await settle();
  assert.deepEqual(calls.at(-1), ["save", { applicationId: "app-a", interviewId: "iv-1" }]);
  assert.match(stub("ApplicationDetailPanel").calendarMessage, /已保存/u);

  saved = { outcome: "canceled" };
  await stub("ApplicationDetailPanel").onCalendarFile("save", interview);
  await settle();
  assert.equal(stub("ApplicationDetailPanel").calendarMessage, undefined, "a canceled save says nothing");

  await stub("ApplicationDetailPanel").onCalendarFile("open", interview);
  await settle();
  assert.deepEqual(calls.at(-1), ["open", { applicationId: "app-a", interviewId: "iv-1" }]);
});

test("the calendar menu of an interview works without and with a system calendar", async (t) => {
  const chosen: any[] = [];
  const props = {
    interviews: [interview, interviewRecord("iv-2", { scheduledAt: null })], reminders: [],
    onCalendarFile: (action: string, value: any) => chosen.push([action, value.id]),
    onSyncInterview: (value: any) => chosen.push(["sync", value.id]),
  };
  const Panel = await loadComponent("ApplicationSchedulePanel");
  const windows = mountSfc(Panel, { ...props, calendarSupported: false });
  const triggers = windows.root.byClass("interview-calendar-trigger");
  assert.equal(triggers.length, 1, "an interview without a time has nothing to add to a calendar");
  await triggers[0]!.props.onClick();
  await settle();
  assert.equal(byText(windows.root, "同步到系统日历"), undefined);
  await byText(windows.root, "用日历应用打开").props.onClick();
  await triggers[0]!.props.onClick();
  await settle();
  await byText(windows.root, "保存日历文件（.ics）").props.onClick();
  windows.unmount();

  const mac = mountSfc(Panel, { ...props, calendarSupported: true });
  t.after(mac.unmount);
  await mac.root.byClass("interview-calendar-trigger")[0]!.props.onClick();
  await settle();
  await byText(mac.root, "同步到系统日历").props.onClick();
  assert.deepEqual(chosen, [["open", "iv-1"], ["save", "iv-1"], ["sync", "iv-1"]]);
});

test("an upcoming interview has a switch for its reminders", async (t) => {
  const muted: string[] = [];
  (globalThis as any).window.coolto.tracker.mutedInterviews = async () => [...muted];
  (globalThis as any).window.coolto.tracker.muteInterview = async (input: any) => {
    if (input.muted) muted.push(input.interviewId);
    else muted.splice(muted.indexOf(input.interviewId), 1);
  };
  const Panel = await loadComponent("ApplicationSchedulePanel");
  const view = mountSfc(Panel, {
    interviews: [interviewRecord("iv-next", { scheduledAt: "2099-01-05T10:00" })], reminders: [],
  });
  t.after(view.unmount);
  await settle();
  const button = () => view.root.find((node: any) => node.props["data-testid"] === "interview-reminder")[0]!;
  assert.equal(button().props["aria-pressed"], true);
  await button().props.onClick();
  await settle();
  assert.deepEqual(muted, ["iv-next"]);
  assert.equal(button().props["aria-pressed"], false);
  await button().props.onClick();
  await settle();
  assert.deepEqual(muted, []);
  assert.equal(button().props["aria-pressed"], true);
});

test("settings say what works on this system", async (t) => {
  const Settings = await loadComponent("CalendarSettings");
  const windows = mountSfc(Settings, { api: { platform: "win32", calendar } });
  await settle();
  assert.match(windows.root.text, /日历文件/u);
  assert.doesNotMatch(windows.root.text, /macOS|不支持/u);
  assert.equal(windows.root.byTag("button").length, 0, "nothing to enable");
  windows.unmount();
  supported = true;
  const mac = mountSfc(Settings, { api: { platform: "darwin", calendar } });
  reset(t, mac);
  await settle();
  assert.match(mac.root.text, /仅写入权限/u);
  assert.match(mac.root.text, /日历文件/u);
});

test("deleting an application offers the same for all its interviews", async (t) => {
  linked = ["iv-1"];
  released = { removed: 0, kept: 1 };
  const view = await openTracker(t);
  await stub("ApplicationDetailPanel").onDelete();
  await settle();
  assert.match(view.root.text, /同时删除系统日历里的事件（1 个）/u);
  await byText(view.root, "删除记录").props.onClick();
  await settle();
  assert.deepEqual(calls.slice(-2), [
    ["deleted", "app-a"], ["release", { applicationId: "app-a", removeEvents: true }],
  ]);
  assert.match(view.root.text, /手动删除/u, "an event that could not be removed is said out loud");
});
