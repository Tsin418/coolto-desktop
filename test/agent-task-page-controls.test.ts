import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { mountComposable, settle } from "./support/renderer-mount.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";

// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real code.
const base = "../src/desktop/renderer/src/agent-tasks/";
const load = async (name: string): Promise<any> => import(`${base}${name}`);
const { agentTaskActions } = await load("agent-task-actions.js");
const { useAgentTasks } = await load("use-agent-tasks.js");
const { useHeldSubmissions } = await load("use-held-submissions.js");
const labels = await load("agent-task-labels.js");

const now = Date.parse("2026-12-22T08:00:00.000Z");
const grant = { revokedAt: null, expiresAt: "2026-12-23T08:00:00.000Z" };
const detail = (status: string, over: object | null = {}) =>
  ({ task: { status }, grant: over ? { ...grant, ...over } : null });
const shown = (status: string, over?: object | null) => Object.entries(
  agentTaskActions(detail(status, over), now)).filter(([, value]) => value).map(([key]) => key);

test("every task state offers a way out and no button that cannot work", () => {
  assert.deepEqual(shown("queued"), ["start", "stop"]);
  assert.deepEqual(shown("running"), ["pause", "stop"]);
  assert.deepEqual(shown("waiting"), ["resume", "stop"]);
  assert.deepEqual(shown("paused"), ["resume", "stop"]);
  // Stop was offered on a failed task and did nothing.
  for (const ended of ["failed", "completed", "partially_completed", "canceled", "expired"]) {
    assert.deepEqual(shown(ended), ["retry"], ended);
  }
  // A kind that is gone keeps its results and nothing else.
  assert.deepEqual(Object.values(agentTaskActions(
    { task: { status: "waiting", retired: true }, grant }, now)).filter(Boolean), []);
  // An expired or revoked grant can never be resumed: a retry asks for a new one.
  const expired = { expiresAt: "2026-12-21T08:00:00.000Z" };
  assert.deepEqual(shown("waiting", expired), ["retry", "stop"]);
  assert.deepEqual(shown("paused", { revokedAt: "2026-12-22T07:00:00.000Z" }), ["retry", "stop"]);
  assert.deepEqual(shown("draft", null), ["stop"]);
  assert.deepEqual(shown("canceled", null), []);
});

const view = (id: string, status: string, updatedAt = "1") => ({ id, status, updatedAt, conversationId: "c" });

test("a started task can be paused while its run is still going", async () => {
  let status = "queued";
  let endRun = () => undefined as void;
  const calls: string[] = [];
  const api = { agentTasks: {
    list: async () => [view("A", status, status)],
    get: async () => ({ task: view("A", status, status) }),
    start: () => { status = "running"; return new Promise((resolve) => {
      endRun = () => { status = "waiting"; resolve({ task: view("A", status, status) }); };
    }); },
    pause: async () => { calls.push("pause"); status = "paused"; return { task: view("A", status, status) }; },
  } };
  const mounted = mountComposable(() => useAgentTasks(api)) as any;
  try {
    await settle();
    const page = mounted.result;
    const starting = page.act("start");
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(page.detail.value.task.status, "running", "the page shows the run it started");
    assert.equal(page.busy.value, undefined, "the buttons stay blocked for the whole run");
    await page.act("pause");
    assert.deepEqual(calls, ["pause"]);
    endRun();
    await starting;
    assert.equal(page.busy.value, undefined);
  } finally { mounted.unmount(); }
});

test("the page follows loops that wake up by themselves and says why the list is empty", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  let tasks = [view("A", "waiting", "1")];
  let broken = false;
  const api = { agentTasks: {
    list: async () => { if (broken) throw new Error(
      "Error invoking remote method 'agent-tasks:list': AgentHarnessStateUnreadableError: 读不了"); return tasks; },
    get: async (id: string) => ({ task: tasks.find((task) => task.id === id) }),
    startOver: async () => { broken = false; tasks = []; },
  } };
  const mounted = mountComposable(() => useAgentTasks(api)) as any;
  try {
    await settle();
    const page = mounted.result;
    assert.equal(page.detail.value.task.status, "waiting");
    tasks = [view("A", "running", "2")];
    mock.timers.tick(3_000);
    await settle();
    assert.equal(page.detail.value.task.status, "running");
    broken = true;
    await page.load();
    assert.equal(page.unavailable.value, true);
    assert.match(page.error.value, /读不了/u);
    assert.doesNotMatch(page.error.value, /Error invoking|agent-tasks:list/u);
    await page.startOver();
    assert.equal(page.unavailable.value, false);
    assert.equal(page.tasks.value.length, 0);
  } finally { mounted.unmount(); mock.timers.reset(); }
});

test("deleting a task selects the next one; a failed delete keeps it and says so", async () => {
  let ids = ["A", "B"];
  let fail = true;
  const api = { agentTasks: {
    list: async () => ids.map((id) => view(id, "canceled")),
    get: async (id: string) => ({ task: view(id, "canceled") }),
    delete: async (id: string) => { if (fail) throw new Error("磁盘已满"); ids = ids.filter((value) => value !== id); },
  } };
  const mounted = mountComposable(() => useAgentTasks(api)) as any;
  try {
    await settle();
    const page = mounted.result;
    await page.remove();
    assert.equal(page.error.value, "磁盘已满");
    assert.equal(page.selectedId.value, "A");
    fail = false;
    await page.remove();
    assert.equal(page.selectedId.value, "B");
    await page.remove();
    assert.equal(page.selectedId.value, undefined);
    assert.equal(page.detail.value, undefined);
  } finally { mounted.unmount(); }
});

test("a held submission leaves the list only when the choice was saved", async () => {
  let held = [{ id: "s1", company: "星河科技", role: "后端开发工程师", state: "site_unclear" }];
  const calls: unknown[] = [];
  let fail = true;
  const api = { agentTasks: {
    heldSubmissions: async () => held,
    resolveSubmission: async (...args: unknown[]) => {
      calls.push(args);
      if (fail) throw new Error("正在提交并等待网站结果，请稍候再核对");
      held = [];
      return { applicationId: "a1" };
    },
  } };
  const mounted = mountComposable(() => useHeldSubmissions(api)) as any;
  try {
    await settle();
    const band = mounted.result;
    await band.resolve("s1", "submitted");
    assert.equal(band.items.value.length, 1);
    assert.equal(band.error.value, "正在提交并等待网站结果，请稍候再核对");
    fail = false;
    await band.resolve("s1", "submitted");
    assert.equal(band.items.value.length, 0);
    assert.equal(band.error.value, undefined);
    assert.equal(band.recorded.value, "星河科技 · 后端开发工程师");
    assert.deepEqual(calls.at(-1), ["s1", "submitted"]);
  } finally { mounted.unmount(); }
});

test("states, activity and refusals are shown in words, in both languages", () => {
  const texts = [
    ...["draft", "awaiting_consent", "queued", "running", "waiting", "paused", "completed",
      "partially_completed", "failed", "canceled", "expired"].map((status) =>
      labels.taskStateLabel({ status, waitingReason: null, retired: false })),
    ...["timer", "external_event", "approval", "takeover", "answer"].map((waitingReason) =>
      labels.taskStateLabel({ status: "waiting", waitingReason, retired: false })),
    labels.taskStateLabel({ status: "canceled", waitingReason: null, retired: true }),
    ...["browser_click_element", "browser_submit", "unknown_tool"].map(labels.toolLabel),
    ...["domain_not_allowed", "human_required", "new_reason"].map((title) =>
      labels.activityLabel({ kind: "policy", title })),
    ...["timer.ready", "mail.received", "user.takeover"].map((title) =>
      labels.activityLabel({ kind: "event", title })),
    ...["pending", "delivered", "acknowledged", "dead_letter", "block", "ask"].map(labels.actionStatusLabel),
    labels.actionProblemLabel("submission_confirmation_uncertain"),
    labels.actionProblemLabel("grant_revoked_before_receipt"),
  ];
  setLocale("en-US");
  try {
    for (const text of texts) {
      assert.match(text, /[一-鿿]/u, `${text} is a code, not a text`);
      assert.doesNotMatch(translate(text), /[一-鿿]/u, `${text} has no English text`);
    }
  } finally { setLocale("zh-CN"); }
});
