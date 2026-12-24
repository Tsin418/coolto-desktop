import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { ApprovalManager } from "../src/approvals/approval-manager.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { AgentTaskProposalService } from
  "../src/desktop/main/agent-task/agent-task-proposal-service.js";
import {
  mailScheduleLoopTemplate,
  resumeJobLoopTemplate,
} from "../src/tools/ai-native-loop-templates.js";
import { createPrepareAiNativeLoopTools } from
  "../src/tools/prepare-ai-native-loops.js";

test("resume job template freezes one Resume and the complete managed apply scope", () => {
  const input = resumeJobLoopTemplate({
    conversationId: "conversation", goal: "Find matching roles",
    resumeId: "resume-1", resumeTitle: "Backend Resume",
    resumeContentHash: "a".repeat(64),
    sources: [{ provider: "greenhouse", sourceKey: "acme", company: "Acme" }],
    applicationDomains: ["careers.acme.example"], validDays: 7,
  });
  assert.equal(input.assetPolicy.submissionMode, "confirm_each");
  assert.equal(input.assetPolicy.resumeContentHash, "a".repeat(64));
  assert.deepEqual(input.jobCriteria.sources, [
    { provider: "greenhouse", sourceKey: "acme", company: "Acme" },
  ]);
  assert.ok(input.allowedActions.includes("resume.read"));
  assert.ok(input.allowedActions.includes("jd.write"));
  assert.ok(input.allowedActions.includes("browser.submit"));
  assert.deepEqual(input.allowedDomains, [
    // Greenhouse serves today's postings from job-boards.greenhouse.io.
    "boards-api.greenhouse.io", "boards.greenhouse.io", "job-boards.greenhouse.io",
    "careers.acme.example",
  ]);
});

test("mail schedule template freezes direction, source and local polling", () => {
  assert.throws(() => mailScheduleLoopTemplate({
    conversationId: "conversation", goal: "Track interview mail",
    directions: ["received"], browserWebmail: false,
    mailConnectionIds: [], allowedDomains: [], pollIntervalMinutes: 15,
    validDays: 7,
  }), /请选择内置浏览器或一个已连接的邮箱/u);
  assert.throws(() => mailScheduleLoopTemplate({
    conversationId: "conversation", goal: "Track sent mail",
    directions: ["sent"], browserWebmail: false,
    mailConnectionIds: ["gmail-1"], allowedDomains: [], pollIntervalMinutes: 15,
    validDays: 7,
  }), /看发出的邮件需要用内置浏览器/u);
  const input = mailScheduleLoopTemplate({
    conversationId: "conversation", goal: "Track interview mail",
    directions: ["received", "sent"], browserWebmail: true,
    mailConnectionIds: [], allowedDomains: ["mail.example"],
    pollIntervalMinutes: 15, validDays: 7,
  });
  assert.equal(input.connectorPolicy?.appSchedule, true);
  assert.deepEqual(input.connectorPolicy?.scheduleMailDirections, ["received", "sent"]);
  assert.equal(input.connectorPolicy?.pollIntervalMinutes, 15);
  assert.ok(input.allowedActions.includes("tracker.interview.update"));
});

test("specialized loop tool creates only an immutable approval proposal", async () => {
  const services = new AgentHarnessServices(
    "owner",
    new AgentHarnessStateRepository(
      "owner", new MemoryAgentHarnessStatePersistence(),
    ),
  );
  const proposals = new AgentTaskProposalService(services);
  const executors = new ActionExecutorRegistry();
  executors.register("agent_task.provision", {
    execute: async () => ({ summary: "not executed in this test" }),
  });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  const tool = createPrepareAiNativeLoopTools({
    conversationId: "conversation", proposals, approvals,
    resumes: { getResume: async () => ({
      id: "resume-1", title: "Backend Resume", status: "active",
      qualityStatus: "passed", contentHash: "a".repeat(64),
    }) } as never,
  }).find((item) => item.name === "prepare_resume_job_loop")!;
  const result = await tool.execute("loop", {
    goal: "Find matching roles", resumeId: "resume-1",
    resumeTitle: "Backend Resume", resumeContentHash: "a".repeat(64),
    sources: [{ provider: "lever", sourceKey: "acme", company: "Acme" }],
    applicationDomains: [], validDays: 7,
  });
  assert.equal((await services.tasks.list()).length, 0);
  assert.equal(approvals.listPending()[0]?.actionType, "agent_task.provision");
  assert.match(JSON.stringify(result.details), /resume_job_apply/u);
  await assert.rejects(tool.execute("stale", {
    goal: "Find matching roles", resumeId: "resume-1",
    resumeTitle: "Stale title", resumeContentHash: "a".repeat(64),
    sources: [{ provider: "lever", sourceKey: "acme", company: "Acme" }],
    applicationDomains: [], validDays: 7,
  }), /内容有变化，请重新选一份/u);
});
