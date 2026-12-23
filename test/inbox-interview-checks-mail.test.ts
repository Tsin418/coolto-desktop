import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from "../src/agent-task/agent-harness-state-repository.js";
import { InboxSignalApplicationService } from "../src/desktop/main/agent-task/inbox-signal-application-service.js";
import { InboxSignalInterviewService } from "../src/desktop/main/agent-task/inbox-signal-interview-service.js";
import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { createInboxInterviewApprovalDraft } from "../src/inbox-signals/inbox-action-approval.js";
import { InboxSignalController } from "../src/inbox-signals/inbox-signal-controller.js";
import type { InterviewInput, InterviewRound } from "../src/tracker/child-types.js";
import type { ApplicationStatus } from "../src/tracker/types.js";
import { MemoryEvidenceStore, mailMessage, pagesAdapter } from "./support/inbox-loop-fixture.js";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** One mail in a connected mailbox, read and classified by the Agent as news about the application at Acme. */
async function classified(bodyText: string, options: { status?: ApplicationStatus; quote?: string; receivedAt?: string } = {}) {
  const evidence = new MemoryEvidenceStore("owner");
  const harness = new AgentHarnessServices("owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()), evidence);
  const task = await harness.tasks.create("conversation", "Track mail");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash, allowedDomains: [], blockedDomains: [],
    allowedActions: ["mail.read", "mail.classify", "tracker.application.update", "tracker.interview.update", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {}, unattended: true, policyVersion: "be5",
    connectorPolicy: { mailConnectionIds: ["gmail-1"], appSchedule: true, scheduleMailDirections: ["received"] },
    validFrom: new Date(now - 1_000).toISOString(), expiresAt: new Date(now + 60_000).toISOString(),
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const box = { id: "gmail-1", provider: "gmail" as const, accountEmail: "me@mail.example", accessToken: async () => "token" };
  const application = { id: "a-1", companyName: "Acme Labs", roleName: "Data Analyst", status: options.status ?? "interviewing", deletedAt: null };
  const applications = {
    getApplication: async () => structuredClone(application),
    listApplications: async () => ({ items: [structuredClone(application)], nextCursor: null }),
  } as unknown as ApplicationSyncStore;
  const controller = new InboxSignalController("conversation", harness, { get: async () => box, list: async () => [box] },
    [pagesAdapter([mailMessage("m-1", { bodyText, receivedAt: options.receivedAt ?? "2026-12-22T04:00:00.000Z" })])], applications);
  const [event] = await controller.fetch({ connectionId: "gmail-1" });
  const signal = await controller.record({ eventId: event!.eventId, kind: "interview_invite", confidence: 95,
    applicationId: "a-1", rationale: "Invitation", evidenceQuotes: [options.quote ?? "Acme Labs"] });
  const interviews = { list: async (): Promise<InterviewRound[]> => [] } as unknown as InterviewSyncStore;
  const service = new InboxSignalInterviewService("conversation", harness, applications, interviews, new InterviewProposalService(interviews));
  return {
    evidence, status: () => new InboxSignalApplicationService("conversation", harness, applications).prepare(signal.id),
    card: async (value: Partial<InterviewInput>) => createInboxInterviewApprovalDraft(await service.prepare({
      signalId: signal.id, mutation: "create",
      value: { roundNumber: 1, interviewType: "video", scheduledAt: "2026-12-29T14:00", timezone: zone, status: "scheduled", ...value },
    })).preview.warnings ?? [],
  };
}
const INVITATION = "Hello, Acme Labs would like to meet you on December 29, 2026 at 14:00.\nLink: https://meet.example/1\nYou will talk to Dana Reyes.";
const DIFFERS = "这里的时间和邮件原文对不上，请以邮件为准核对。";

test("an interview from a connected mailbox is compared with that mail", async () => {
  const { card } = await classified(INVITATION);
  await assert.rejects(card({ scheduledAt: "2026-12-30T14:00" }), /应为 2026-12-29 14:00/u);
  await assert.rejects(card({ locationOrLink: "https://evil.example/1" }), /没有逐字出现在邮件里/u);
  await assert.rejects(card({ interviewer: "Someone Else" }), /没有逐字出现在邮件里/u);
  const right = await card({ locationOrLink: "https://meet.example/1", interviewer: "Dana Reyes" });
  assert.ok(right.includes("邮件没有写明时区，这里按这台电脑的时区计算。"));
  assert.ok(!right.includes(DIFFERS));
});

test("a value the Agent insists on reaches the card with a warning", async () => {
  const { card } = await classified(INVITATION);
  await assert.rejects(card({ scheduledAt: "2026-12-30T14:00" }), /再用同样的内容调用一次/u);
  assert.ok((await card({ scheduledAt: "2026-12-30T14:00" })).includes(DIFFERS));
});

test("“tomorrow” counts from the day where the sender is", async () => {
  // 21:30 on 22 December in San Francisco.
  const { card } = await classified("Acme Labs here. Can we call you tomorrow at 5pm PT?", { receivedAt: "2026-12-23T05:30:00.000Z" });
  assert.deepEqual((await card({ scheduledAt: "2026-12-23T17:00", timezone: "America/Los_Angeles" }))
    .filter((note) => note === DIFFERS || /两种理解/u.test(note)), []);
});

test("a mail that is advertising or wants money says so on both cards", async () => {
  const mail = await classified("Acme Labs has selected you. Pay a $75 training fee via bank transfer. Interview: December 29, 2026 at 14:00.", { status: "interviewing" });
  assert.ok((await mail.card({})).some((note) => /可能是诈骗/u.test(note)));
  const applied = await classified("Acme Labs has jobs for you. Unsubscribe here.", { status: "applied" });
  assert.deepEqual((await applied.status()).notes, ["bulk_mail"]);
});

test("without the copy of the mail the card says that nothing was compared", async () => {
  const { card, evidence } = await classified(INVITATION);
  evidence.expireAll();
  assert.ok((await card({ scheduledAt: "2026-12-30T14:00" })).includes("这封邮件的本机副本已经没有了，无法再和原文核对。"));
});

test("a quote that runs over a line break in the mail is still a quote, other words are not", async () => {
  await classified("Acme Labs would like\r\n to meet you", { quote: "Acme Labs would like to meet you" });
  await assert.rejects(classified("Acme Labs would like\r\n to meet you", { quote: "Acme Labs offers you the job" }), /逐字/u);
});
