import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { bindBrowserAgentCommands } from
  "../src/desktop/main/agent-task/bind-browser-agent-commands.js";
import type { BrowserAgentCommandHandler, BrowserAgentStatusBridge } from
  "../src/desktop/main/browser/browser-agent-status-bridge.js";
import type { UserServices } from "../src/desktop/main/user-services.js";

async function setup(prompt: () => Promise<void>) {
  const services = new AgentHarnessServices("owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()));
  const now = Date.now();
  const { task } = await services.tasks.provision({
    conversationId: "conversation", goal: "Find roles",
    grant: {
      allowedDomains: ["jobs.example"], blockedDomains: [],
      allowedActions: ["browser.read", "task.lifecycle"],
      jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, connectorPolicy: {},
      submissionBudget: {}, unattended: true,
      validFrom: new Date(now - 1_000).toISOString(),
      expiresAt: new Date(now + 86_400_000).toISOString(), policyVersion: "test",
    },
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const agentTasks = new AgentTaskRunner(services, {
    prompt, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  let run!: BrowserAgentCommandHandler;
  const status = {
    onCommand: (handler: BrowserAgentCommandHandler) => { run = handler; },
    controlFor: () => "user",
  } as unknown as BrowserAgentStatusBridge;
  bindBrowserAgentCommands(status,
    async () => ({ agentHarness: services, agentTasks }) as unknown as UserServices);
  const settled = (command: "resume" | "takeover") => Promise.race([
    Promise.resolve(run(command, task.id)).then(() => "done"),
    new Promise<string>((resolve) => { setTimeout(() => resolve("still pending"), 1_000).unref(); }),
  ]);
  return { services, settled, task };
}

test("giving the page back is done once the task runs, so it can be taken over again", async () => {
  // The buttons are off while a command is pending: waiting for the whole run (minutes) left
  // the user without 我来操作, 暂停 and 停止 for as long as the Agent worked.
  let end = (): void => undefined;
  const { services, settled, task } = await setup(() => new Promise((resolve) => { end = resolve; }));
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  assert.equal(await settled("takeover"), "done");
  assert.equal(await settled("resume"), "done");
  assert.equal((await services.tasks.get(task.id)).status, "running");
  assert.equal(await settled("takeover"), "done");
  assert.equal((await services.tasks.get(task.id)).status, "paused");
  end();
});

test("a task that cannot continue still reports the failed command", async () => {
  const { services, settled, task } = await setup(async () => undefined);
  await services.tasks.setHostStatus(task.id, "canceled");
  await assert.rejects(settled("resume"));
});
