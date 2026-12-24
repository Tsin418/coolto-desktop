import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from
  "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import type { InboxMessagePayloadV1 } from "../src/inbox-signals/inbox-signal-types.js";
import { QuietInboxCheck } from "../src/inbox-signals/quiet-inbox-check.js";
import { clearlyUnrelated } from "../src/inbox-signals/unrelated-mail.js";

const mail = (subject: string, bodyText: string, over: Partial<InboxMessagePayloadV1> = {}): InboxMessagePayloadV1 => ({
  version: 1, provider: "gmail", connectionId: "gmail-1", direction: "received",
  sourceMessageId: subject, internetMessageId: null, sender: "news@shop.example", subject,
  receivedAt: "2026-12-24T01:00:00.000Z", bodyText, ...over,
});
const ADVERT = mail("Winter sale", "Everything 30% off this week. Unsubscribe: https://shop.example/u");
const INVITATION = mail("Interview invitation", "We would like to invite you to an interview on Monday at 10:00.");

test("only advertising and lists of openings are left out", () => {
  const unrelated = (value: InboxMessagePayloadV1) => clearlyUnrelated(value, ["星河科技有限公司", "Northwind"]);
  assert.equal(unrelated(ADVERT), true);
  assert.equal(unrelated(mail("本周精选好物", "全场五折。点此取消订阅")), true);
  assert.equal(unrelated(mail("30+ new jobs for you", "Backend Engineer at Acme, Berlin. Manage your job alerts")), true);
  assert.equal(unrelated(mail("为您推荐 12 个岗位", "后端开发工程师，薪资面议。点此取消订阅")), true);

  assert.equal(unrelated(INVITATION), false);
  assert.equal(unrelated(mail("Winter sale", "Everything 30% off this week.")), false, "nothing shows that many people got it");
  assert.equal(unrelated(mail("星河科技 年终回顾", "感谢一路相伴。点此取消订阅")), false, "a company of the tracker");
  assert.equal(unrelated(mail("Your application", "Thanks for applying. Unsubscribe")), false);
  assert.equal(unrelated(mail("12 new jobs for you", "Your application to Acme was viewed. Unsubscribe")), false);
  assert.equal(unrelated(mail("在线测评通知", "请于周五前完成。取消订阅")), false);
  assert.equal(unrelated({ ...ADVERT, direction: "sent" }), false);
});

async function waitingMailTask(policy: Record<string, string[] | boolean | string> = {}) {
  const harness = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
    { read: async () => undefined } as never,
  );
  const task = await harness.tasks.create("conversation", "Watch mail");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash, allowedDomains: [], blockedDomains: [],
    allowedActions: ["mail.read", "mail.classify", "task.lifecycle"], jobCriteria: { loopKind: "mail_app_schedule" },
    assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    connectorPolicy: { browserWebmail: false, mailConnectionIds: ["gmail-1"], scheduleMailDirections: ["received"], ...policy },
    unattended: true, validFrom: new Date(now - 1_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(),
    policyVersion: "be5", confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  await harness.signals.saveCursor({
    taskId: task.id, provider: "gmail", connectionId: "gmail-1", cursor: "100", updatedAt: new Date(now).toISOString(),
  });
  const wakeAfter = new Date(now + 1_000).toISOString();
  await new TaskLifecycleController("conversation", harness).wait({ reason: "timer", wakeAfter, summary: "poll mail" });

  const box = { messages: [] as InboxMessagePayloadV1[], cursor: "101", more: false, fail: false, cursors: [] as (string | null)[] };
  const quiet = new QuietInboxCheck(harness,
    { get: async (id) => ({ id, provider: "gmail", accountEmail: "me@example.com", accessToken: async () => "token" }) },
    [{ provider: "gmail", hasMore: () => box.more, fetch: async ({ cursor }) => {
      box.cursors.push(cursor);
      if (box.fail) throw new Error("offline");
      return { messages: box.messages, cursor: box.cursor };
    } }],
    { listApplications: async () => ({ items: [{ companyName: "星河科技" }] }) });
  let prompts = 0;
  const runner = new AgentTaskRunner(harness, {
    prompt: async () => { prompts += 1; }, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  const scheduler = new AgentTaskScheduler(harness, runner, undefined, (value, at) => quiet.nextWake(value, at));
  return {
    harness, task, box, tick: (at: number) => scheduler.tick(at), dueAt: Date.parse(wakeAfter) + 1,
    prompts: () => prompts, cursor: () => harness.signals.cursor(task.id, "gmail", "gmail-1"),
    wakeAfter: async () => (await harness.tasks.get(task.id)).waiting?.wakeAfter,
  };
}

test("without new mail the check ends without the model and comes back later", async () => {
  const value = await waitingMailTask();
  await value.tick(value.dueAt);
  assert.equal(value.prompts(), 0);
  assert.equal(await value.wakeAfter(), new Date(value.dueAt + 15 * 60_000).toISOString());
  await value.tick(value.dueAt + 60_000);
  assert.equal(value.box.cursors.length, 1, "not before the next time");
  value.box.messages = [ADVERT];
  value.box.cursor = "102";
  value.box.more = true;
  const next = value.dueAt + 15 * 60_000;
  await value.tick(next);
  assert.deepEqual([value.prompts(), await value.cursor()], [0, "102"], "advertising is no work either");
  assert.equal(await value.wakeAfter(), new Date(next + 60_000).toISOString(), "more pages are waiting");
});

test("mail about an application, or a mailbox that fails, wakes the Agent", async () => {
  const value = await waitingMailTask();
  value.box.messages = [ADVERT, INVITATION];
  await value.tick(value.dueAt);
  assert.equal(value.prompts(), 1);
  assert.equal(await value.cursor(), "100", "the Agent reads the same mail again");

  const offline = await waitingMailTask();
  offline.box.fail = true;
  await offline.tick(offline.dueAt);
  assert.equal(offline.prompts(), 1, "its run tells the user what is wrong");
});

test("the browser mailbox and answers that are waiting always go to the Agent", async () => {
  const browser = await waitingMailTask({ browserWebmail: true });
  await browser.tick(browser.dueAt);
  assert.deepEqual([browser.prompts(), browser.box.cursors.length], [1, 0]);

  const answered = await waitingMailTask();
  await answered.harness.events.enqueue({
    taskId: answered.task.id, source: "approval", type: "approval.accepted", trust: "trusted_system",
    occurredAt: new Date().toISOString(), dedupeKey: "approval:1", payloadRef: null, payloadHash: answered.task.goalHash,
  });
  await answered.tick(answered.dueAt);
  assert.equal(answered.prompts(), 1);
});

test("a wake that changed while the mailbox was read is left alone", async () => {
  const { harness, task, wakeAfter } = await waitingMailTask();
  const before = await wakeAfter();
  await harness.timers.postpone(task.id, "2020-01-01T00:00:00.000Z", "2030-01-01T00:00:00.000Z");
  assert.equal(await wakeAfter(), before);
});
