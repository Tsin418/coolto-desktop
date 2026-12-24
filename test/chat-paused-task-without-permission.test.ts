// "继续完成" / "重新开始" below a stopped run, in a chat whose task is paused but can
// no longer run (its permission was withdrawn, or ran out while it was paused).
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { readAgentTaskDetail, toAgentTaskView } from "../src/desktop/main/agent-task/agent-task-view.js";
import { at, conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";

const { api } = installChatApi();
const { agentTaskActions } = await import(
  new URL("../src/desktop/renderer/src/agent-tasks/agent-task-actions.ts", import.meta.url).href);
const { terminalActions } = await import(
  new URL("../src/desktop/renderer/src/chat/continue-request.ts", import.meta.url).href);

const OWNER_ID = "owner-review";
const CHAT = "A";
const DAY = 86_400_000;

/** A task that ran in chat A and was stopped there with the Stop button: paused, as in agent-task-stopped-in-chat. */
async function stoppedTask(grantLastsFor: number) {
  const services = new AgentHarnessServices(OWNER_ID, new AgentHarnessStateRepository(
    OWNER_ID, new MemoryAgentHarnessStatePersistence(),
  ));
  const task = await services.tasks.create(CHAT, "Check my applications");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER_ID, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [], allowedActions: ["task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: false, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + grantLastsFor).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const prompts: string[] = [];
  const runner = new AgentTaskRunner(services, {
    prompt: async (conversationId) => { prompts.push(conversationId); return { stoppedByUser: true }; },
    cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  assert.equal((await runner.start(task.id)).status, "paused");
  return { services, runner, taskId: task.id, prompts };
}

/** The real chat session, with the task API backed by the real runner. */
async function chatOver(t: TestContext, world: Awaited<ReturnType<typeof stoppedTask>>) {
  const sent: string[] = [];
  Object.assign(api, { agentTasks: {
    list: async () => (await world.services.tasks.list()).map((task) => toAgentTaskView(task, false)),
    get: (id: string) => readAgentTaskDetail(world.services, id),
    resume: async (id: string) => { await world.runner.resume(id); },
  } });
  api.conversations.get = async (id: string) => conversation(id, [message("user", 1, "Start a task")]);
  const { chat, unmount } = await mountChatSession();
  t.after(unmount);
  await chat.selectConversation(CHAT);
  const actions = terminalActions({ lastRun: () => null, unanswered: () => false, retry: async () => undefined,
    resumeTask: (chat as unknown as { resumeTask(): Promise<boolean> }).resumeTask,
    sendRequest: (text: string) => { sent.push(text); } });
  return { chat, actions, sent };
}

test("control: a paused task that may still run is resumed by the button", async (t) => {
  const world = await stoppedTask(DAY);
  const { chat, actions, sent } = await chatOver(t, world);
  await actions.continueLastRun();
  assert.equal(world.prompts.length, 2, "the task ran a second time");
  assert.deepEqual([sent, chat.runError.value], [[], undefined]);
});

for (const button of ["continueLastRun", "restartLastRun"] as const) {
  test(`${button}: after the permission was withdrawn the button still does something`, async (t) => {
    const world = await stoppedTask(DAY);
    await world.runner.revoke(world.taskId, "user");
    const detail = await readAgentTaskDetail(world.services, world.taskId);
    assert.equal(detail.task.status, "paused", "a revoked task stays paused for good");
    assert.equal(agentTaskActions(detail, Date.now()).resume, false, "the task page offers no 继续 for it");

    const { chat, actions, sent } = await chatOver(t, world);
    await actions[button]();
    assert.equal(world.prompts.length, 1, "the task cannot run again");
    // The chat offers what the task page does not, and it can only fail.
    assert.deepEqual({ error: chat.runError.value, messages: sent.length }, { error: undefined, messages: 1 });
  });
}

test("continueLastRun: the same when the permission ran out while the task was paused", async (t) => {
  const world = await stoppedTask(DAY);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 2 * DAY });
  const detail = await readAgentTaskDetail(world.services, world.taskId);
  assert.equal(agentTaskActions(detail, Date.now()).resume, false, "the task page offers no 继续 for it");
  // The user's last message is older than the pause, as in the chat of any task.
  assert.ok(at(1) < detail.task.updatedAt);

  const { chat, actions, sent } = await chatOver(t, world);
  await actions.continueLastRun();
  assert.deepEqual({ error: chat.runError.value, messages: sent.length }, { error: undefined, messages: 1 });
});
