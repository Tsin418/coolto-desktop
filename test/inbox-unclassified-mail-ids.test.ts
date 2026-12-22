import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";

// After a checkpoint the agent no longer has the event ids it was given with the mail. Without
// them in the refusal it can never classify the mail, and a webmail loop stays blocked.
async function pendingMail(count: number) {
  const services = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await services.tasks.create("conversation", "Track recruiting mail");
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.push((await services.events.enqueue({
      taskId: task.id, source: "mail", type: "mail.message_received", trust: "external_untrusted",
      occurredAt: new Date().toISOString(), dedupeKey: `mail-${index}`,
      payloadRef: null, payloadHash: "hash",
    })).id);
  }
  const refusal = await services.signals.assertAllMailEventsClassified(task.id)
    .then(() => "", (error: Error) => error.message);
  return { services, task, ids, refusal };
}

test("the unclassified-mail refusal names each waiting event", async () => {
  const { services, task, ids, refusal } = await pendingMail(2);
  assert.match(refusal, /仍有 2 封邮件未分类/u);
  for (const id of ids) assert.ok(refusal.includes(id), id);
  await services.events.deadLetter(ids[0]!);
  await assert.rejects(services.signals.assertAllMailEventsClassified(task.id), (error: Error) =>
    !error.message.includes(ids[0]!) && error.message.includes(ids[1]!));
});

test("a long backlog names the first twenty and still gives the full count", async () => {
  const { ids, refusal } = await pendingMail(25);
  assert.match(refusal, /仍有 25 封邮件未分类/u);
  assert.deepEqual(ids.map((id) => refusal.includes(id)), ids.map((_id, index) => index < 20));
});
