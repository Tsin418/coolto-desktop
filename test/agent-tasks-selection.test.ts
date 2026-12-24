import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { mountComposable, settle } from "./support/renderer-mount.js";

interface AgentTasksView {
  detail: { value: { task: { id: string; status: string } } | undefined };
  selectedId: { value: string | undefined };
  load(): Promise<void>;
  select(taskId: string): Promise<void>;
  act(action: "start" | "resume" | "pause" | "cancel" | "revoke"): Promise<void>;
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const tasksModule = "../src/desktop/renderer/src/agent-tasks/use-agent-tasks.js";
const { useAgentTasks } = (await import(tasksModule)) as {
  useAgentTasks(api: unknown, initialTaskId?: () => string | undefined): AgentTasksView;
};

function task(id: string, status = "waiting") {
  return { id, status, conversationId: `c-${id}` };
}

/** get() answers wait until the test releases them, oldest first per task id. */
function gatedApi(statuses: Record<string, string>) {
  const pending = new Map<string, Array<() => void>>();
  const actions: string[] = [];
  const api = { agentTasks: {
    list: async () => Object.keys(statuses).map((id) => task(id, statuses[id])),
    get: (id: string) => new Promise((resolve) => {
      pending.set(id, [...pending.get(id) ?? [], () => resolve({ task: task(id, statuses[id]) })]);
    }),
    cancel: async (id: string) => { actions.push(`cancel:${id}`); return { task: task(id, "cancelled") }; },
    pause: async (id: string) => { actions.push(`pause:${id}`); throw new Error("pause failed"); },
  } };
  const release = (id: string) => {
    const next = pending.get(id)?.shift();
    assert.ok(next, `no pending get for ${id}`);
    next();
  };
  const releaseAll = (id: string) => {
    for (const next of pending.get(id)?.splice(0) ?? []) next();
  };
  return { api, actions, release, releaseAll };
}

test("Refresh keeps the user's selection instead of jumping back to the focus request", async () => {
  const api = { agentTasks: {
    list: async () => [task("X"), task("Y")],
    get: async (id: string) => ({ task: task(id) }),
  } };
  // The browser / settings focus request stays set on the shell after it is handled.
  const mounted = mountComposable(() => useAgentTasks(api as never, () => "X"));
  try {
    const view = mounted.result;
    await settle();
    assert.equal(view.detail.value?.task.id, "X", "the focus request opens its task first");
    await view.select("Y");
    await view.load();
    assert.equal(view.selectedId.value, "Y");
    assert.equal(view.detail.value?.task.id, "Y", "Refresh switched the inspector back to X");
  } finally { mounted.unmount(); }
});

test("an older detail answer never replaces the task the user clicked later", async () => {
  const { api, release } = gatedApi({ A: "waiting", B: "waiting" });
  const mounted = mountComposable(() => useAgentTasks(api as never));
  try {
    const view = mounted.result;
    await settle();
    release("A");
    await settle();
    const slowA = view.select("A");
    const clickB = view.select("B");
    release("B");
    await clickB;
    release("A");
    await slowA;
    assert.equal(view.selectedId.value, "B");
    assert.equal(view.detail.value?.task.id, "B", "inspector shows A while B is selected");
  } finally { mounted.unmount(); }
});

test("the 1s poll refreshes the running task without overriding a newer click", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const { api, actions, release } = gatedApi({ A: "running", B: "waiting" });
  const mounted = mountComposable(() => useAgentTasks(api as never));
  try {
    const view = mounted.result;
    await settle();
    release("A");
    await settle();
    assert.equal(view.detail.value?.task.id, "A");
    mock.timers.tick(1_000); // the poll asks for A
    const click = view.select("B");
    release("B");
    await click;
    release("A"); // the poll answer lands last
    await settle();
    assert.equal(view.selectedId.value, "B", "the poll changed the selection");
    assert.equal(view.detail.value?.task.id, "B", "inspector shows A while B is selected");
    mock.timers.tick(1_000); // B is not running: nothing to poll
    await view.act("cancel");
    assert.deepEqual(actions, ["cancel:B"], "Cancel acted on a task other than the one shown");
  } finally {
    mounted.unmount();
    mock.timers.reset();
  }
});

// The window kept offering 开始 for seconds after 开始, for a search that was already over.
test("a task that was just started shows what became of it a second later, in the list too", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  let status = "queued";
  const api = { agentTasks: { list: async () => [task("A", status)], get: async () => ({ task: task("A", status) }) } };
  const mounted = mountComposable(() => useAgentTasks(api as never));
  try {
    const view = mounted.result as AgentTasksView & { tasks: { value: Array<{ status: string }> } };
    await settle();
    status = "completed";
    mock.timers.tick(1_000);
    await settle();
    assert.equal(view.detail.value?.task.status, "completed");
    assert.equal(view.tasks.value[0]?.status, "completed", "the list says the same as the page");
  } finally { mounted.unmount(); mock.timers.reset(); }
});

test("a failed action on an earlier task does not pull the selection back to it", async () => {
  const { api, actions, release, releaseAll } = gatedApi({ A: "running", B: "waiting" });
  const mounted = mountComposable(() => useAgentTasks(api as never));
  try {
    const view = mounted.result;
    await settle();
    release("A");
    await settle();
    const pausing = view.act("pause");
    const click = view.select("B");
    await settle(); // the pause fails and re-reads its task
    release("B");
    await click;
    releaseAll("A");
    await pausing;
    await settle();
    assert.deepEqual(actions, ["pause:A"]);
    assert.equal(view.selectedId.value, "B", "the failed pause re-selected A");
    assert.equal(view.detail.value?.task.id, "B");
  } finally { mounted.unmount(); }
});
