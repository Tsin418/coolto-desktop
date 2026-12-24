// Saying how an interview went took six presses through the details and the status list.
import assert from "node:assert/strict";
import test from "node:test";
import { defineComponent, h, ref } from "vue";

import { applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ApplicationCard", "InterviewItem", "InterviewOutcomeButtons"]);
(globalThis as any).window = { coolto: { tracker: { overview: async () => ({}), mutedInterviews: async () => [] } } };
// Renderer modules; the variables keep them out of the Node program of the type check.
const outcomesModule = "../src/desktop/renderer/src/tracker/interview-outcomes.js";
const { provideInterviewOutcomes } = await import(outcomesModule);

const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const past = interviewRecord("iv-past", { scheduledAt: at(-5), status: "scheduled", applicationId: "app-a" });
const coming = interviewRecord("iv-coming", { scheduledAt: at(48), status: "scheduled", applicationId: "app-a" });

async function show(name: "ApplicationCard" | "InterviewItem", interview: typeof past) {
  const Component = await loadComponent(name);
  const application = applicationRecord("app-a", { status: "interviewing" });
  const view = mountSfc(defineComponent({
    setup() {
      provideInterviewOutcomes({
        application: () => application, interviews: () => [interview], reload: async () => undefined, next: () => undefined,
      });
      const props = name === "ApplicationCard"
        ? { application, interviews: [interview], reminders: [] }
        : { item: interview, busy: false, calendarSupported: false, calendarBusy: false, expanded: ref(false).value };
      return () => h(Component, props);
    },
  }));
  await settle();
  const labels = () => view.root.byTag("button").map((node) => node.text.trim());
  return { ...view, labels };
}

test("a card asks how a round that is over went, and not one that is still to come", async () => {
  const over = await show("ApplicationCard", past);
  assert.deepEqual(["通过", "没通过", "还在等"].filter((label) => !over.labels().includes(label)), []);
  over.unmount();
  const later = await show("ApplicationCard", coming);
  assert.equal(later.labels().includes("通过"), false);
  later.unmount();
});

test("before its time the result can be written down on asking", async () => {
  const view = await show("InterviewItem", coming);
  assert.equal(view.labels().includes("通过"), false);
  const early = view.root.byTag("button").find((node) => node.props["data-testid"] === "interview-early-result")!;
  early.props.onClick({});
  await settle();
  assert.ok(view.labels().includes("通过"));
  assert.equal(view.labels().includes("没面成"), false, "nobody has missed a talk that is still to come");
  view.unmount();
});

test("the group of result buttons on a card says whose round it is", async () => {
  const over = await show("ApplicationCard", past);
  const group = over.root.find((node) => node.props.role === "group")[0]!;
  assert.match(String(group.props["aria-label"]), / · 这场面试结果如何$/u);
  over.unmount();
});
