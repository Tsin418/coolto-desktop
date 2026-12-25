import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { AgentTaskProposalService } from "../src/desktop/main/agent-task/agent-task-proposal-service.js";
import type { AgentTaskDelegationInput } from "../src/desktop/shared/types.js";
import { createPrepareAgentTaskTool } from "../src/tools/prepare-agent-task.js";
import { chatWithAllTools } from "./support/chat-toolbox.js";

// The periodic inbox check and the unattended job search did what a shorter way already does.
const ASKED = ["帮我定期检查邮箱里的面试通知", "后台自动帮我找岗位", "Check my inbox every day", "Find jobs for me automatically"];

test("a chat can no longer set up a periodic inbox check or an automatic job search", async () => {
  for (const text of ASKED) {
    const chat = chatWithAllTools();
    await chat.send(text);
    assert.deepEqual(chat.names().filter((name) => /loop/u.test(name)), [], text);
  }
});

test("the assistant is told what to say instead of that it cannot", async () => {
  for (const text of ASKED) {
    const chat = chatWithAllTools();
    const { systemPrompt } = await chat.send(text);
    assert.match(systemPrompt, /授权码连接邮箱/u, text);
    assert.match(systemPrompt, /连续投递/u, text);
    assert.doesNotMatch(systemPrompt, /prepare_resume_job_loop|prepare_mail_schedule_loop|定时检查邮箱这类/u, text);
  }
  // Also before any group for tasks is loaded.
  const chat = chatWithAllTools();
  assert.match((await chat.send("你好")).systemPrompt, /授权码连接邮箱[^\n]*连续投递/u);
});

function prepareTool() {
  const prepared: unknown[] = [];
  const service = new AgentTaskProposalService({} as never);
  const tool = createPrepareAgentTaskTool({
    conversationId: "chat",
    proposals: { prepare: (input: AgentTaskDelegationInput) => { prepared.push(input); return service.prepare(input); } } as never,
    approvals: { request: async () => ({ id: "a" }) } as never,
  });
  const base = { goal: "g", allowedDomains: [], allowedActions: [], unattended: true, validDays: 7 };
  const run = (value: Record<string, unknown>) => tool.execute("call", { ...base, ...value } as never);
  return { prepared, run };
}

test("the general task tool refuses both under another name", async () => {
  const { prepared, run } = prepareTool();
  await assert.rejects(run({
    allowedActions: ["mail.read", "mail.classify"],
    connectorPolicy: { mailConnectionIds: ["gmail-1"], pollIntervalMinutes: 15 },
  }), /授权码连接邮箱/u);
  for (const action of ["jobs.search", "jobs.evaluate"]) {
    await assert.rejects(run({ allowedActions: [action] }), /连续投递/u);
  }
  assert.deepEqual(prepared, []);
});

test("one look at a connected mailbox and other browser work are still prepared", async () => {
  const { prepared, run } = prepareTool();
  await run({ allowedActions: ["mail.read"], connectorPolicy: { mailConnectionIds: ["gmail-1"] } });
  await run({ allowedActions: ["browser.read"], allowedDomains: ["careers.example.com"] });
  assert.equal(prepared.length, 2);
});

test("tasks of both kinds that already exist are not retired", async () => {
  const source = await readFile(new URL("../src/agent-task/retired-loops.ts", import.meta.url), "utf8");
  const retired = /RETIRED_LOOPS[^\n]*\[([^\]]*)\]/u.exec(source)?.[1] ?? "";
  assert.ok(retired.length > 0);
  assert.doesNotMatch(retired, /resume_job_apply|mail_app_schedule/u);
});

test("the empty task page does not send anyone to a button that is gone", async () => {
  const view = await readFile(new URL(
    "../src/desktop/renderer/src/agent-tasks/AgentTasksView.vue", import.meta.url), "utf8");
  assert.doesNotMatch(view, /自动找岗|定期检查/u);
});
