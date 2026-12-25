import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import { MAX_VALID_DAYS, taskExpiry } from "../agent-task/task-expiry.js";
import { INSTEAD_OF_TASKS } from "../agent/prompt/task-rules.js";
import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { JsonValue } from "../agent-task/json-types.js";
import type { AgentTaskProposalService } from "../desktop/main/agent-task/agent-task-proposal-service.js";
import { createAgentTaskApprovalDraft } from "../desktop/main/agent-task/agent-task-approval.js";

const jsonObject = Type.Record(Type.String(), Type.Unknown());
const parameters = Type.Object({
  goal: Type.String({ minLength: 1, maxLength: 4000 }),
  allowedDomains: Type.Array(Type.String({ maxLength: 500 }), { maxItems: 100 }),
  blockedDomains: Type.Optional(
    Type.Array(Type.String({ maxLength: 500 }), { maxItems: 100 }),
  ),
  allowedActions: Type.Array(Type.String({ maxLength: 200 }), { maxItems: 50 }),
  jobCriteria: Type.Optional(jsonObject),
  assetPolicy: Type.Optional(jsonObject),
  answerPolicy: Type.Optional(jsonObject),
  connectorPolicy: Type.Optional(jsonObject),
  unattended: Type.Boolean(),
  validDays: Type.Integer({
    minimum: 1, maximum: MAX_VALID_DAYS, description: "任务最多运行多少天",
  }),
});

/** Only the job search and the inbox check have a kind: their cards say in fixed words what they do. */
function withoutKind(value: Record<string, unknown> = {}): Record<string, JsonValue> {
  const { loopKind: _kind, ...rest } = value;
  return rest as Record<string, JsonValue>;
}

/** A periodic inbox check and a job search can no longer be set up, under any name. */
function refuseRetiredEntry(value: { allowedActions: string[]; connectorPolicy?: Record<string, unknown> }): void {
  if (value.connectorPolicy?.pollIntervalMinutes !== undefined ||
      value.allowedActions.some((action) => /^\s*jobs\./u.test(action))) {
    throw new Error(`现在不能新建定期查邮箱和自动找岗位的任务。请告诉用户：${INSTEAD_OF_TASKS}`);
  }
}

export function createPrepareAgentTaskTool(input: {
  conversationId: string;
  proposals: AgentTaskProposalService;
  approvals: ApprovalManager;
}): AgentTool<typeof parameters> {
  return {
    name: "prepare_agent_task",
    label: "准备后台任务",
    description:
      "把一件要在后台做的事整理成确认卡：做什么、能打开哪些网站、最多几天。用户点开始后才运行，" +
      "只在 App 打开时运行。不能发送邮件；提交申请永远由用户自己点。允许 browser.submit" +
      "（准备好申请并交给用户提交）时，assetPolicy 必须有 resumeId、resumeTitle、" +
      "resumeContentHash 和 submissionMode=confirm_each。",
    parameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      refuseRetiredEntry(value);
      const proposal = input.proposals.prepare({
        conversationId: input.conversationId,
        goal: value.goal,
        allowedDomains: value.allowedDomains,
        blockedDomains: value.blockedDomains ?? [],
        allowedActions: value.allowedActions,
        jobCriteria: withoutKind(value.jobCriteria),
        assetPolicy: (value.assetPolicy ?? {}) as Record<string, JsonValue>,
        answerPolicy: (value.answerPolicy ?? {}) as Record<string, JsonValue>,
        connectorPolicy: withoutKind(value.connectorPolicy),
        unattended: value.unattended,
        expiresAt: taskExpiry(value.validDays),
      });
      const approval = await input.approvals.request(
        createAgentTaskApprovalDraft(proposal),
        { proposalId: proposal.id },
      );
      return {
        content: [{ type: "text", text: JSON.stringify({
          proposalId: proposal.id,
          approvalRequestId: approval.id,
          instruction: "确认卡已显示，等用户点开始；不要重复创建，也不要先动手做。",
        }) }],
        details: { proposal, approvalRequestId: approval.id },
      };
    },
  };
}
