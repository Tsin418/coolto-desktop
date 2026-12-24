import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskProposalService } from "../src/desktop/main/agent-task/agent-task-proposal-service.js";
import { createAgentTaskApprovalDraft } from
  "../src/desktop/main/agent-task/agent-task-approval.js";

function service() {
  const repository = new AgentHarnessStateRepository(
    "owner",
    new MemoryAgentHarnessStatePersistence(),
  );
  const services = new AgentHarnessServices("owner", repository);
  return { services, proposals: new AgentTaskProposalService(services) };
}

const input = () => ({
  conversationId: "conversation",
  goal: "Find backend roles",
  allowedDomains: ["jobs.example"],
  blockedDomains: [],
  allowedActions: ["browser.read", "browser.control", "task.lifecycle"],
  jobCriteria: { minimumMatch: 80 },
  assetPolicy: {},
  answerPolicy: {},
  unattended: true,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
});

test("Delegation proposal has no side effect before execute and replay is idempotent", async () => {
  const value = service();
  const proposal = value.proposals.prepare(input());
  assert.equal((await value.services.tasks.list()).length, 0);
  assert.equal(proposal.minimumMatch, 80);
  assert.equal(proposal.dailyApplicationLimit, null);
  assert.equal(proposal.mailSendAlwaysManual, true);
  assert.equal(proposal.appOpenOnly, true);

  const taskId = await value.proposals.execute(proposal.id);
  assert.equal(await value.proposals.execute(proposal.id), taskId);
  const task = await value.services.tasks.get(taskId);
  assert.equal(task.status, "queued");
  assert.ok(task.grantId);
});

test("Delegation proposal always includes the internal task lifecycle", () => {
  const proposal = service().proposals.prepare({
    ...input(),
    allowedActions: ["browser.read"],
  });
  assert.deepEqual(proposal.input.allowedActions, ["browser.read", "task.lifecycle"]);
});

test("a task whose end is missing or already over is refused", () => {
  for (const expiresAt of ["not-a-date", new Date(Date.now() - 1_000).toISOString()]) {
    assert.throws(() => service().proposals.prepare({ ...input(), expiresAt }), /任务的结束时间已经过了/u);
  }
  assert.throws(() => service().proposals.prepare({
    ...input(), connectorPolicy: { autoStartAfter: "soon" },
  }), /第一次运行的时间写法不对/u);
});

test("the card says what happens and names no internal permission", () => {
  const content = JSON.stringify(createAgentTaskApprovalDraft(service().proposals.prepare(input())));
  assert.match(content, /打开并查看这些网站/u);
  assert.match(content, /最后一步都由你来点/u);
  assert.doesNotMatch(content, /browser\.|task\.lifecycle|Loop|Grant|授权|域名/u);
});

test("AI Native apply and App schedule policies are frozen in the grant", () => {
  const value = service();
  assert.throws(() => value.proposals.prepare({
    ...input(),
    allowedActions: [
      "browser.read", "resume.read", "browser.submit", "tracker.application.create",
    ],
  }), /resumeId.*resumeContentHash.*confirm_each/u);
  const apply = value.proposals.prepare({
    ...input(),
    allowedActions: [
      "browser.read", "resume.read", "browser.submit", "tracker.application.create",
    ],
    assetPolicy: {
      resumeId: "resume-1", resumeTitle: "Resume",
      resumeContentHash: "a".repeat(64), submissionMode: "confirm_each",
    },
  });
  assert.match(JSON.stringify(createAgentTaskApprovalDraft(apply)), /不提交申请、不发消息：最后一步都由你来点/u);

  assert.throws(() => value.proposals.prepare({
    ...input(), allowedActions: [
      "mail.read", "mail.classify", "tracker.application.read",
      "tracker.application.update", "tracker.interview.update",
    ],
    connectorPolicy: { appSchedule: true, mailConnectionIds: ["gmail-1"] },
  }), /选定看收到的还是发出的邮件/u);
  const schedule = value.proposals.prepare({
    ...input(), allowedActions: [
      "mail.read", "mail.classify", "tracker.application.read",
      "tracker.application.update", "tracker.interview.update",
    ],
    connectorPolicy: {
      appSchedule: true, scheduleMailDirections: ["received", "sent"],
      mailConnectionIds: ["gmail-1"],
    },
  });
  assert.match(JSON.stringify(createAgentTaskApprovalDraft(schedule)), /等你确认后保存/u);
});

test("The card for a mail task names the mail, not the scope behind it", () => {
  const proposal = service().proposals.prepare({
    ...input(),
    allowedActions: [
      "mail.read", "mail.classify", "tracker.application.read",
    ],
    connectorPolicy: { mailConnectionIds: ["gmail-1"] },
  });
  const draft = createAgentTaskApprovalDraft(proposal);
  assert.match(JSON.stringify(draft.preview), /读取你的求职邮件/u);
  assert.doesNotMatch(JSON.stringify(draft.preview), /tracker\.application\.read/u);
});

test("Outlook proposal freezes the exact personal redirect domain set", () => {
  const proposal = service().proposals.prepare({
    ...input(),
    allowedDomains: ["outlook.live.com"],
  });
  assert.deepEqual(proposal.input.allowedDomains, [
    "login.live.com", "login.microsoftonline.com", "outlook.cloud.microsoft",
    "outlook.live.com", "outlook.office.com",
  ]);
});

test("163 proposal freezes the exact entry and mailbox frontend domains", () => {
  const proposal = service().proposals.prepare({
    ...input(),
    allowedDomains: ["mail.163.com"],
  });
  assert.deepEqual(proposal.input.allowedDomains, [
    "hw.mail.163.com", "mail.163.com",
  ]);
});

test("Delegation proposal rejects mail.send and non-domain URLs", () => {
  const value = service();
  assert.throws(
    () => value.proposals.prepare({
      ...input(),
      allowedActions: ["browser.read", "mail.send"],
    }),
    /邮件只能由你自己发送/u,
  );
  assert.throws(
    () => value.proposals.prepare({
      ...input(),
      allowedDomains: ["https://jobs.example/path"],
    }),
    /不像网站地址/u,
  );
  assert.throws(
    () => value.proposals.prepare({
      ...input(), allowedActions: ["mail.read", "mail.classify", "tracker.application.read"],
    }),
    /请选择内置浏览器或一个已连接的邮箱/u,
  );
  assert.throws(() => value.proposals.prepare({
    ...input(), allowedActions: ["mail.read", "mail.classify"],
    connectorPolicy: { mailConnectionIds: ["gmail-1"] },
  }), /能读取投递记录/u);
  assert.doesNotThrow(() => value.proposals.prepare({
    ...input(),
    allowedActions: ["mail.read", "mail.classify", "tracker.application.read"],
    connectorPolicy: { mailConnectionIds: ["gmail-1"] },
  }));
  assert.throws(() => value.proposals.prepare({
    ...input(), allowedActions: [
      "browser.read", "mail.read", "mail.classify", "tracker.application.read",
    ],
    connectorPolicy: { browserWebmail: true },
  }), /允许查看和操作这个网站/u);
  assert.doesNotThrow(() => value.proposals.prepare({
    ...input(),
    allowedActions: [
      "browser.read", "browser.control", "browser.write",
      "mail.read", "mail.classify", "tracker.application.read",
    ],
    connectorPolicy: { browserWebmail: true },
  }));
});
