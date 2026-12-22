import assert from "node:assert/strict";
import test from "node:test";

import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import {
  followUpLoopTemplate, interviewBriefingLoopTemplate, riskDeadlineLoopTemplate, strategyLoopTemplate,
} from "../src/tools/ai-native-extended-loop-templates.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";
import { taskHarness } from "./support/task-harness.js";

// The strategy review read its numbers and was then refused its own result, every time.
const base = { conversationId: "conversation", goal: "goal", expiresAt: "2099-01-01T00:00:00.000Z" };
const autoStartAfter = "2026-01-01T00:00:00.000Z";
const LOOPS = [
  { name: "follow-up", result: "record_follow_up_draft", reads: ["get_application_loop_context"],
    template: followUpLoopTemplate({ ...base, applicationId: "a", checkIntervalHours: 24, autoStartAfter }) },
  { name: "interview briefing", result: "record_interview_brief", reads: ["get_application_loop_context"],
    template: interviewBriefingLoopTemplate({ ...base, applicationId: "a", interviewId: "i",
      researchDomains: [], wakeBeforeMinutes: 60, autoStartAfter }) },
  { name: "strategy review", result: "record_strategy_proposal", reads: ["get_application_strategy_metrics"],
    template: strategyLoopTemplate({ ...base, reviewIntervalDays: 7 }) },
  { name: "risk monitor", result: "record_risk_notice", reads: ["fetch_inbox_events", "record_inbox_signal"],
    template: riskDeadlineLoopTemplate({ ...base, directions: ["received"], browserWebmail: false,
      mailConnectionIds: ["mail"], allowedDomains: [], pollIntervalMinutes: 15 }) },
];

for (const { name, reads, result, template } of LOOPS) {
  test(`a ${name} may save its result after it has read its source`, async () => {
    const value = await taskHarness({
      allowedActions: [...template.allowedActions, "task.lifecycle"], allowedDomains: [] });
    const tools = applyToolCapabilities([...reads, result].map((tool) => ({
      name: tool, label: tool, description: "", parameters: {} as never,
      execute: async () => ({ content: [], details: {} }),
    })));
    const hooks = new ManagedTaskPolicyHooks({
      conversationId: "conversation", services: value.services, tools, sitePolicyAllows: () => true,
      browser: { getActiveTab: () => undefined, listTabs: () => [] } as unknown as BrowserAgentController,
    });
    const refused: string[] = [];
    value.during(async () => {
      for (const [index, tool] of [...reads, result].entries()) {
        const toolCall = { type: "toolCall" as const, name: tool, id: `call-${index}`, arguments: {} };
        const call = { toolCall, args: {}, assistantMessage: { content: [toolCall] } as never, context: {} as never };
        const blocked = await hooks.beforeToolCall(call);
        if (blocked) refused.push(`${tool}: ${blocked.reason}`);
        else await hooks.afterToolCall({ ...call, isError: false, result: { content: [], details: {} } });
      }
    });
    await value.runner.start(value.task.id);
    assert.deepEqual(refused, []);
  });
}
