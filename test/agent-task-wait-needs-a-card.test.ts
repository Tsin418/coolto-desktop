import assert from "node:assert/strict";
import test from "node:test";

import { createAgentTaskLifecycleTools } from "../src/tools/agent-task-lifecycle.js";
import { taskHarness } from "./support/task-harness.js";

async function setup() {
  const value = await taskHarness();
  const tools = createAgentTaskLifecycleTools(value.lifecycle, () => value.approvals.listPending());
  const wait = (name: "task_need_user" | "task_wait", reason: string) =>
    tools.find((tool) => tool.name === name)!.execute("call", { reason, summary: "请确认" } as never);
  const card = () => value.approvals.request({
    actionType: "test.approval", scopeKey: "jd", risk: "write", title: "保存岗位",
    description: "保存岗位", preview: { summary: [] },
  }, {});
  return { ...value, wait, card };
}

test("a task cannot wait for a confirmation that nobody can see", async () => {
  const value = await setup();
  value.during(async () => {
    for (const name of ["task_need_user", "task_wait"] as const) {
      await assert.rejects(value.wait(name, "approval"), /没有等待用户确认的卡片/u);
    }
    await value.wait("task_need_user", "answer");
  });
  await value.runner.start(value.task.id);
  assert.equal((await value.services.tasks.get(value.task.id)).waiting?.reason, "answer");
});

test("it waits when a card is shown, or was answered in the meantime", async () => {
  for (const answered of [false, true]) {
    const value = await setup();
    value.during(async () => {
      const request = await value.card();
      if (answered) await value.approvals.resolve(request.id, { type: "accept" });
      await value.wait("task_need_user", "approval");
    });
    await value.runner.start(value.task.id);
    assert.equal((await value.services.tasks.get(value.task.id)).waiting?.reason, "approval", String(answered));
  }
});
