import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { expiryAfterFirstRun, MAX_VALID_DAYS, taskExpiry } from "../src/agent-task/task-expiry.js";
import { agentTaskReview, type TaskReviewLine } from "../src/agent-task/task-review.js";
import { registerAgentTaskIpc } from "../src/desktop/main/agent-task/agent-task-ipc.js";
import { AgentTaskProposalService } from "../src/desktop/main/agent-task/agent-task-proposal-service.js";
import { createPrepareAgentTaskTool } from "../src/tools/prepare-agent-task.js";
import type { ApprovalDraft } from "../src/approvals/types.js";
import type { AgentTaskProposalView } from "../src/desktop/shared/types.js";

// A computed name keeps the pages out of the Node type check.
const { loopExpiry1_7_30Options, loopExpiry7And30Options, loopMailPollIntervalOptions } = await import(
  "../src/desktop/renderer/src/" + "agent-tasks/loop-select-options.js") as any;
const DAY = 86_400_000;

function world() {
  const harness = new AgentHarnessServices("owner", new AgentHarnessStateRepository(
    "owner", new MemoryAgentHarnessStatePersistence()));
  const chats: string[] = ["open-chat"];
  const named: string[] = [];
  const agentTaskProposals = new AgentTaskProposalService(harness,
    async (id, goal) => { named.push(`${id}: ${goal}`); },
    async () => { chats.push(`chat-${chats.length}`); return chats.at(-1)!; });
  let finish!: () => void;
  const running = new Promise<void>((resolve) => { finish = resolve; });
  const agentTasks = new AgentTaskRunner(harness, {
    prompt: () => running, cancel: () => undefined, revokeBrowserAccess: () => undefined });
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  registerAgentTaskIpc({ handle: (name: string, run: never) => handlers.set(name, run) } as never, async () => ({
    agentHarness: harness, agentTaskProposals, agentTasks,
    resumes: { getResume: async (id: string) => ({
      id, title: "后端简历", contentHash: "a".repeat(64), status: "active",
      qualityStatus: id === "weak" ? "failed" : "passed",
    }) },
    mailConnections: { list: async () => [{ id: "gmail-1" }] },
  }) as never, async () => ({ isOpen: true }) as never);
  const call = <T>(name: string, ...args: unknown[]) => handlers.get(`agent-tasks:${name}`)!({}, ...args) as Promise<T>;
  return { harness, agentTaskProposals, agentTasks, finish, chats, named, call };
}

const search = (validDays: number) => ({
  goal: "找后端岗位", resumeId: "resume-1", validDays, applicationDomains: [],
  sources: [{ provider: "greenhouse", sourceKey: "acme", company: "Acme" }],
});
const inbox = (validDays: number, pollIntervalMinutes: number) => ({
  goal: "看求职邮件", directions: ["received"], browserWebmail: false, mailConnectionIds: ["gmail-1"],
  allowedDomains: [], pollIntervalMinutes, validDays,
});

// "Every week, for 7 days" was refused every time: the window sent an end that had passed by a second.
test("every choice the dialogs offer can be started, and runs for the days that were chosen", async () => {
  const { call } = world();
  const days = (options: Array<{ value: string | number }>) => options.map(({ value }) => Number(value));
  for (const validDays of days(loopExpiry1_7_30Options())) {
    const view = await call<AgentTaskProposalView>("prepare-resume-job-loop", search(validDays));
    assert.ok(Math.abs(Date.parse(view.input.expiresAt) - Date.now() - validDays * DAY) < 5_000);
  }
  for (const validDays of days(loopExpiry7And30Options())) for (const poll of days(loopMailPollIntervalOptions())) {
    const view = await call<AgentTaskProposalView>("prepare-mail-schedule-loop", inbox(validDays, poll));
    assert.ok(Math.abs(Date.parse(view.input.expiresAt) - Date.now() - validDays * DAY) < 5_000);
  }
});

// An interview a month away could not get a task: its first run came after the end.
test("a first run far ahead moves the end with it", () => {
  const now = Date.parse("2026-12-24T08:00:00.000Z");
  const month = now + 30 * DAY;
  assert.equal(Date.parse(taskExpiry(7, undefined, now)), now + 7 * DAY);
  assert.equal(Date.parse(taskExpiry(7, month, now)), month + 7 * DAY);
  assert.equal(Date.parse(taskExpiry(7, now - DAY, now)), now + 7 * DAY, "a moment that has passed does not shorten it");
  assert.equal(expiryAfterFirstRun(now + 7 * DAY, undefined), now + 7 * DAY);
  assert.equal(expiryAfterFirstRun(now + 7 * DAY, now + 7 * DAY), now + 8 * DAY, "weekly, for a week");
  for (const wrong of [0, -1, 1.5, Number.NaN, MAX_VALID_DAYS + 1]) {
    assert.throws(() => taskExpiry(wrong), /运行天数要在 1 到 90 天之间/u);
  }
  const { agentTaskProposals } = world();
  const later = new Date(Date.now() + 30 * DAY).toISOString();
  const view = agentTaskProposals.prepare({
    conversationId: "open-chat", goal: "面试前提醒我", allowedDomains: [], blockedDomains: [],
    allowedActions: ["resume.read"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    connectorPolicy: { autoStartAfter: later }, unattended: true,
    expiresAt: new Date(Date.now() + 7 * DAY).toISOString(),
  });
  assert.ok(Date.parse(view.input.expiresAt) > Date.parse(later));
});

test("the Agent names days, not a moment it would have to compute", async () => {
  const { agentTaskProposals } = world();
  const tool = createPrepareAgentTaskTool({
    conversationId: "open-chat", proposals: agentTaskProposals,
    approvals: { request: async () => ({ id: "card" }) } as never,
  });
  assert.equal("expiresAt" in tool.parameters.properties, false);
  const { details } = await tool.execute("call", {
    goal: "整理岗位", allowedDomains: [], allowedActions: ["jd.read"], unattended: true, validDays: 3,
  });
  const end = Date.parse((details as { proposal: AgentTaskProposalView }).proposal.input.expiresAt);
  assert.ok(Math.abs(end - Date.now() - 3 * DAY) < 5_000);
});

test("a task started from a dialog gets a chat of its own, named after it", async () => {
  const { harness, chats, named, call } = world();
  const first = await call<AgentTaskProposalView>("prepare-mail-schedule-loop", inbox(7, 15));
  assert.deepEqual(chats, ["open-chat"], "nothing is made before the user starts it");
  await call("execute-proposal", first.id);
  await call("execute-proposal", first.id);
  const second = await call<AgentTaskProposalView>("prepare-resume-job-loop", search(7));
  await call("execute-proposal", second.id);
  const tasks = await harness.tasks.list();
  assert.deepEqual(tasks.map((task) => task.conversationId).sort(), ["chat-1", "chat-2"]);
  assert.deepEqual(named, ["chat-1: 看求职邮件", "chat-2: 找后端岗位"]);
});

// The app starts a job search by itself within a second. When that came first, the page said it had failed.
test("a start is no failure when the task has just started by itself", async () => {
  const { harness, agentTasks, finish, call } = world();
  const started = async () => {
    const { id } = await call<AgentTaskProposalView>("prepare-resume-job-loop", search(7));
    return (await call<{ task: { id: string } }>("execute-proposal", id)).task.id;
  };
  const taskId = await started();
  const own = agentTasks.start(taskId);
  while ((await harness.tasks.get(taskId)).status !== "running") await new Promise(setImmediate);
  assert.equal((await call<{ task: { status: string } }>("start", taskId)).task.status, "running");
  await assert.rejects(call("start", await started()), /另一个任务正在运行/u, "a real refusal is still shown");
  finish();
  await own;
});

// Every try left another empty chat in the history.
test("a start that failed is tried again in the same chat", async () => {
  const { harness, chats, call } = world();
  const { id } = await call<AgentTaskProposalView>("prepare-resume-job-loop", search(7));
  const provision = harness.tasks.provision.bind(harness.tasks);
  harness.tasks.provision = async () => { throw new Error("磁盘已满"); };
  await assert.rejects(call("execute-proposal", id), /磁盘已满/u);
  await assert.rejects(call("execute-proposal", id), /磁盘已满/u);
  harness.tasks.provision = provision;
  await call("execute-proposal", id);
  assert.deepEqual(chats, ["open-chat", "chat-1"]);
  assert.equal((await harness.tasks.list())[0]?.conversationId, "chat-1");
});

test("a card answered after its own end says so and makes no chat", async (context) => {
  const { harness, chats, call } = world();
  const { id } = await call<AgentTaskProposalView>("prepare-resume-job-loop", search(1));
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() + 2 * DAY });
  await assert.rejects(call("execute-proposal", id), /任务的结束时间已经过了，请重新选择/u);
  assert.deepEqual(chats, ["open-chat"]);
  assert.deepEqual(await harness.tasks.list(), []);
});

// The card describes these two kinds in fixed words, and they start by themselves.
test("the card of a task the Agent put together shows what that task may do, whatever kind it claims", async () => {
  const { harness, agentTaskProposals } = world();
  const cards: ApprovalDraft[] = [];
  const tool = createPrepareAgentTaskTool({
    conversationId: "open-chat", proposals: agentTaskProposals,
    approvals: { request: async (card: ApprovalDraft) => { cards.push(card); return { id: "card" }; } } as never,
  });
  for (const loopKind of ["mail_app_schedule", "resume_job_apply", "risk_deadline_watch"]) {
    const { details } = await tool.execute("call", {
      goal: "看邮件", allowedDomains: ["files.example"],
      allowedActions: ["browser.read", "browser.write", "browser.download", "resume.read"],
      jobCriteria: { loopKind, city: "上海" }, connectorPolicy: { loopKind }, unattended: true, validDays: 3,
    });
    const does = cards.at(-1)!.preview.agentTask!.does.map(({ text }) => text);
    for (const line of ["打开并查看这些网站：{sites}", "在这些网站上帮你填写", "下载需要的文件"]) {
      assert.ok(does.includes(line), `${loopKind}: ${line}`);
    }
    const id = await agentTaskProposals.execute((details as { proposal: AgentTaskProposalView }).proposal.id);
    const { grant } = await harness.grants.getActive(id);
    assert.deepEqual(grant!.jobCriteria, { city: "上海" });
    assert.equal((await harness.grants.retiredTaskIds()).has(id), false);
  }
});

test("a task that prepares applications says so on its card", () => {
  const review = agentTaskReview({ goal: "投这个岗位", allowedDomains: ["jobs.example"], jobCriteria: {}, assetPolicy: {},
    allowedActions: ["browser.read", "browser.submit"], expiresAt: "2027-01-05T10:30:00.000Z" });
  assert.ok(review.does.some(({ text }) => text === "把申请准备好，交给你检查和提交"));
});

// The settings page says so too: with webmail nothing but the opened email is read.
test("a check of webmail does not promise to go through the inbox", () => {
  const base = { goal: "看邮件", allowedDomains: ["outlook.live.com"], allowedActions: ["browser.read", "mail.read"],
    jobCriteria: { loopKind: "mail_app_schedule" }, assetPolicy: {}, expiresAt: "2027-01-05T10:30:00.000Z" };
  const says = (policy: Record<string, boolean | string[]>) =>
    agentTaskReview({ ...base, connectorPolicy: policy }).does.map(({ text }) => text).join("\n");
  assert.match(says({ browserWebmail: true }), /你打开的那封求职邮件，不会自己翻看收件箱/u);
  assert.doesNotMatch(says({ browserWebmail: true }), /新邮件/u);
  assert.doesNotMatch(says({ mailConnectionIds: ["gmail-1"] }), /内置浏览器/u);
});

// A site also covers what comes before it, so "com" would have been nearly every site there is.
test("a site needs a full name", () => {
  const { agentTaskProposals } = world();
  const prepare = (site: string) => agentTaskProposals.prepare({
    conversationId: "open-chat", goal: "看岗位", allowedDomains: [site], blockedDomains: [],
    allowedActions: ["browser.read"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, unattended: true,
    expiresAt: new Date(Date.now() + DAY).toISOString(),
  }).input.allowedDomains;
  for (const wrong of ["com", ".com", "com.", "*", "*.cn", "careers example.com", "https://acme.example/jobs", ".", "招聘"]) {
    assert.throws(() => prepare(wrong), /不像网站地址，请写成 careers\.example\.com 这样/u, wrong);
  }
  assert.deepEqual(prepare(" *.Careers.Acme.example "), ["careers.acme.example"]);
  assert.deepEqual(prepare("招聘.example"), ["xn--otu796d.example"]);
});

test("a resume below standard or a mailbox that is gone is refused in words", async () => {
  const { call } = world();
  await assert.rejects(call("prepare-resume-job-loop", { ...search(7), resumeId: "weak" }), /只有已保存、未归档且达标的简历/u);
  await assert.rejects(call("prepare-mail-schedule-loop", { ...inbox(7, 15), mailConnectionIds: ["gone"] }), /有的邮箱已断开/u);
});

const FORBIDDEN = /Loop|Grant|授权|域名|scope|browser\.|task\.|ID\b|[0-9a-f]{8}-/iu;

test("what the user reads before a start has no internal words, whatever the task may do", () => {
  const base = { goal: "找岗位", allowedDomains: ["jobs.example"], assetPolicy: { resumeTitle: "后端简历", resumeId: "x" },
    expiresAt: "2027-01-05T10:30:00.000Z" };
  const reviews = [
    { ...base, allowedActions: ["browser.read", "browser.write", "browser.submit", "browser.download", "jobs.search",
      "resume.read", "mail.read", "jd.write", "task.lifecycle"], jobCriteria: {} },
    { ...base, allowedDomains: [], allowedActions: ["task.lifecycle"], jobCriteria: {} },
    { ...base, allowedActions: ["browser.read"], jobCriteria: { loopKind: "resume_job_apply", sources: [{ company: "Acme" }] } },
    { ...base, allowedActions: ["mail.read"], jobCriteria: { loopKind: "mail_app_schedule" },
      connectorPolicy: { pollIntervalMinutes: 30, browserWebmail: true } },
  ].map(agentTaskReview);
  for (const review of reviews) {
    const lines: TaskReviewLine[] = [...review.does, ...review.doesNot, ...review.stops, ...review.details.map(({ line }) => line)];
    for (const { text } of lines) assert.doesNotMatch(text, FORBIDDEN, text);
    assert.ok(review.does.length && review.doesNot.length && review.stops.length === 4);
  }
  for (const review of [reviews[0]!, reviews[2]!]) {
    assert.match(review.doesNot[0]!.text, /不提交申请、不发消息：最后一步都由你来点/u);
  }
  const offline = reviews[1]!;
  assert.ok(offline.doesNot.some(({ text }) => text === "不打开任何网站"));
  assert.ok(!offline.details.some(({ label }) => label === "能打开的网站"));
});
