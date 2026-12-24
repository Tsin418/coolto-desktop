import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { AgentTaskLeadView, DesktopApi } from "../src/desktop/shared/types.js";
import { mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["TaskLeads", "TaskLeadRow"]);
(globalThis as any).window ??= { coolto: {} };
const { default: TaskLeads } = await import(pathToFileURL(
  `${process.cwd()}/src/desktop/renderer/src/agent-tasks/TaskLeads.vue`,
).href);

const lead = (id: number, over: Partial<AgentTaskLeadView> = {}): AgentTaskLeadView => ({
  id: `lead-${id}`, company: "Acme", role: `Engineer ${id}`, location: "Hong Kong",
  targetUrl: `https://jobs.lever.co/acme/${id}`, state: "new", score: null, shortlisted: false,
  rationale: null, dismissed: false, savedJdId: null, ...over,
});

function mount(leads: AgentTaskLeadView[]) {
  const calls: string[] = [];
  const api = { agentTasks: {
    saveLead: async (_task: string, id: string) => { calls.push(`save ${id}`); return { jdId: `jd-${id}`, outcome: "saved" }; },
    dismissLead: async (_task: string, id: string) => { calls.push(`dismiss ${id}`); },
  } } as unknown as DesktopApi;
  const { root, unmount } = mountSfc(TaskLeads, {
    api, taskId: "task", leads, refresh: async () => undefined,
    onApply: (jdId: string) => calls.push(`apply ${jdId}`), onOpenPage: (url: string) => calls.push(`open ${url}`),
  });
  const press = async (text: string) => {
    root.byTag("button").find((node) => node.text.includes(text))!.props.onClick();
    await settle();
  };
  return { calls, root, unmount, press };
}

test("every found job can be reached, with the reason it fits, and applying saves it first", async () => {
  const leads = [lead(0, { score: 88, shortlisted: true, rationale: "Go 经验对得上" }),
    ...Array.from({ length: 62 }, (_, index) => lead(index + 1))];
  const { calls, root, unmount, press } = mount(leads);
  assert.match(root.text, /63 个，1 个合适/u);
  assert.match(root.text, /Go 经验对得上/u);
  assert.equal(root.byClass("lead-row").length, 10);
  await press("再显示 50 个");
  await press("再显示 3 个");
  assert.equal(root.byClass("lead-row").length, 63);
  await press("去投递");
  assert.deepEqual(calls, ["save lead-0", "apply jd-lead-0"]);
  assert.equal(root.byClass("small-primary-button").length, 1, "only the job that fits stands out");
  unmount();
});

test("nobody is told that no job fits before somebody looked", () => {
  const { root, unmount } = mount([lead(1), lead(2)]);
  assert.match(root.text, /2 个岗位/u);
  assert.doesNotMatch(root.text, /合适/u);
  unmount();
});

// Saving takes a moment. The user had already opened another task when "saved" appeared there,
// and applying took them away from what they were reading.
test("an answer that comes after the user opened another task is not shown there", async () => {
  const { useTaskLeads } = await import("../src/desktop/renderer/src/" + "agent-tasks/use-task-leads.js") as any;
  let taskId = "task-1";
  let answer!: (value: unknown) => void;
  let refuse!: (cause: unknown) => void;
  const api = { agentTasks: { saveLead: () => new Promise((resolve, reject) => { answer = resolve; refuse = reject; }) } };
  const leads = useTaskLeads(api, { taskId: () => taskId, changed: async () => undefined });
  const saving = leads.save("lead-1");
  taskId = "task-2"; leads.clear();
  answer({ jdId: "jd-1", outcome: "saved" });
  assert.equal(await saving, undefined, "nothing to open from the other task");
  assert.equal(leads.notice.value, undefined);
  const failing = leads.save("lead-2");
  taskId = "task-3"; leads.clear();
  refuse(new Error("没有保存成功"));
  await failing;
  assert.equal(leads.error.value, undefined);
  assert.equal(leads.busyId.value, undefined);
});
