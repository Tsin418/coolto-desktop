import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import {
  applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle, stub, stubs,
} from "./support/tracker-sfc.js";

// A non-literal specifier keeps this renderer module out of the Node type check.
const clashModule = "../src/desktop/renderer/src/tracker/interview-clash-warnings.js";
registerSfc(["ApplicationTrackerView", "ApplicationTrackerDialogs", "ApplicationActionBar", "InterviewItem"]);

const DAY = 86_400_000;
let applications: any[] = [];
(globalThis as any).window = {
  coolto: {
    data: { onChanged: () => () => undefined },
    applications: {
      list: async () => ({ items: [...applications], nextCursor: null }),
      references: async () => ({ jds: [], resumes: [], files: [] }),
      prepareTransition: async (input: any) => ({ id: `${input.applicationId}:${input.transition.toStatus}` }),
      executeProposal: async (id: string) => {
        const [target, status] = id.split(":");
        applications = applications.map((item) => item.id === target ? { ...item, status } : item);
        return applications.find((item) => item.id === target);
      },
    },
    tracker: {
      overview: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }),
      syncIssues: async () => [],
    },
  },
};

async function open(t: TestContext, context: Record<string, unknown> = {}) {
  applications = [applicationRecord("app-a", { status: "applied" })];
  const { shallowRef, defineComponent, h } = await import("vue");
  const View = await loadComponent("ApplicationTrackerView");
  const current = shallowRef(context);
  const view = mountSfc(defineComponent({ setup: () => () => h(View, { context: current.value }) }));
  t.after(() => view.unmount());
  await settle();
  const button = (text: string) => view.root.byTag("button").find((node) => node.text === text);
  return { ...view, button, context: current };
}

test("the panel that helps to apply can ask the open tracker to record it", async (t) => {
  const view = await open(t);
  assert.equal(stubs("ApplicationCreateDialog").length, 0);
  view.context.value = { create: { jdId: "jd-9", deliveryMethod: "platform_chat" } };
  await settle();
  assert.deepEqual(stub("ApplicationCreateDialog").initial, { jdId: "jd-9", deliveryMethod: "platform_chat" });
});

test("an application recorded a moment ago opens in the tracker that was already there", async (t) => {
  const view = await open(t);
  applications = [...applications, applicationRecord("app-new", { status: "applied" })];
  view.context.value = { applicationId: "app-new" };
  await settle();
  await settle();
  assert.equal(stub("ApplicationDetailShell").application.id, "app-new");
});

test("choosing cards ends when the board is left: the calendar opens applications again", async (t) => {
  await open(t);
  stub("TrackerViewToolbar").onSelect();
  await settle();
  assert.ok(stub("ApplicationTrackerStage").chosen);
  stub("TrackerViewToolbar")["onUpdate:view"]("calendar");
  await settle();
  stub("ApplicationTrackerStage").onOpen(applications[0]);
  await settle();
  assert.equal(stub("ApplicationDetailShell").application.id, "app-a");
});

test("the way back is gone once the status was changed again", async (t) => {
  const view = await open(t);
  stub("ApplicationTrackerStage").onTransition(applications[0], "screening");
  await settle();
  assert.ok(view.button("撤销"));
  stub("ApplicationTrackerStage").onTransition(applications[0], "rejected");
  await settle();
  await stub("ApplicationTransitionDialog").onConfirm(null);
  await settle();
  assert.equal(applications[0].status, "rejected");
  assert.equal(Boolean(view.button("撤销")), false);
});

test("an interview that is over, or one with an employer who said no, clashes with nothing", async (t) => {
  const { defineComponent, h } = await import("vue");
  const Item = await loadComponent("InterviewItem");
  const { provideInterviewClashes } = await import(clashModule);
  const warnings = (offset: number, status = "applied") => {
    const at = (minutes: number) => new Date(Date.now() + offset + minutes * 60_000).toISOString();
    const mine = interviewRecord("iv-a", { applicationId: "app-a", scheduledAt: at(0) });
    const other = interviewRecord("iv-b", { applicationId: "app-b", scheduledAt: at(15) });
    const view = mountSfc(defineComponent({ setup() {
      provideInterviewClashes(() => [mine, other], () => [
        applicationRecord("app-a"), applicationRecord("app-b", { status })]);
      return () => h(Item, { item: mine });
    } }));
    t.after(view.unmount);
    return view.root.byClass("interview-clash").length;
  };
  assert.deepEqual([warnings(DAY), warnings(-DAY), warnings(DAY, "rejected")], [1, 0, 0]);
});

test("the copied mark belongs to the number that was copied", async (t) => {
  const { defineComponent, h, shallowRef } = await import("vue");
  const Item = await loadComponent("InterviewItem");
  const copied: string[] = [];
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: {
    writeText: async (text: string) => { copied.push(text); },
  } } });
  const place = shallowRef("会议号 123-456-789");
  const view = mountSfc(defineComponent({ setup: () => () => h(Item, {
    item: interviewRecord("iv", { interviewType: "video", locationOrLink: place.value }),
  }) }));
  t.after(view.unmount);
  const button = () => view.root.byClass("interview-access")[0]!.byTag("button")[0]!;
  await button().props.onClick();
  await settle();
  assert.deepEqual([copied, button().text], [["123456789"], "已复制"]);
  place.value = "会议号 987-654-321";
  await settle();
  assert.equal(button().text, "复制会议号 987654321");
});

test("the button beside a link says what it opens, and opens it", async (t) => {
  const opened: string[] = [];
  (globalThis as any).window.coolto.shell = { openExternal: async (url: string) => { opened.push(url); } };
  const button = async (interviewType: string) => {
    const view = mountSfc(await loadComponent("InterviewItem"), { item: interviewRecord("iv", {
      interviewType, locationOrLink: "https://example.com/1", scheduledAt: new Date(Date.now() + DAY).toISOString(),
    }) });
    t.after(view.unmount);
    const link = view.root.byClass("interview-access")[0]!.byTag("button")[0]!;
    await link.props.onClick();
    return link.text.trim();
  };
  assert.equal(await button("video"), "进入会议");
  assert.equal(await button("onsite"), "打开链接", "a map is no meeting");
  assert.equal(await button("assessment"), "打开链接");
  assert.deepEqual(opened, Array(3).fill("https://example.com/1"));
});
