import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import { MAX_VALID_DAYS } from "../agent-task/task-expiry.js";
import { BOARD_PROVIDERS, MAX_SOURCE_KEY_CHARS } from "../job-search/boards/board-address.js";
import type { ApprovalManager } from "../approvals/approval-manager.js";
import { createAgentTaskApprovalDraft } from
  "../desktop/main/agent-task/agent-task-approval.js";
import type { AgentTaskProposalService } from
  "../desktop/main/agent-task/agent-task-proposal-service.js";
import type { ResumePublicationGateway } from "../resume/save/types.js";
import type { InboxSignalController } from
  "../inbox-signals/inbox-signal-controller.js";
import {
  mailScheduleLoopTemplate,
  resumeJobLoopTemplate,
  type MailScheduleLoopInput,
  type ResumeJobLoopInput,
} from "./ai-native-loop-templates.js";

const validDays = Type.Integer({
  minimum: 1, maximum: MAX_VALID_DAYS, description: "任务最多运行多少天",
});
const source = Type.Object({
  provider: Type.Union(BOARD_PROVIDERS.map((name) => Type.Literal(name))),
  sourceKey: Type.String({ minLength: 1, maxLength: MAX_SOURCE_KEY_CHARS,
    description: "招聘页网址里的公司标识，如 jobs.lever.co/acme 是 acme；Workday 写 公司/wd5/站点，Moka 写 social/公司/编号，Teamtailor 写域名" }),
  company: Type.String({ minLength: 1, maxLength: 300 }),
});
const resumeJobParameters = Type.Object({
  goal: Type.String({ minLength: 1, maxLength: 4000 }),
  resumeId: Type.String({ minLength: 1, maxLength: 200 }),
  resumeTitle: Type.String({ minLength: 1, maxLength: 500 }),
  resumeContentHash: Type.String({ pattern: "^[0-9a-f]{64}$" }),
  sources: Type.Array(source, { minItems: 1, maxItems: 20 }),
  applicationDomains: Type.Array(Type.String({ minLength: 1, maxLength: 500 }), {
    maxItems: 50,
  }),
  validDays,
});
const mailScheduleParameters = Type.Object({
  goal: Type.String({ minLength: 1, maxLength: 4000 }),
  directions: Type.Array(Type.Union([
    Type.Literal("received"), Type.Literal("sent"),
  ]), { minItems: 1, maxItems: 2 }),
  browserWebmail: Type.Boolean(),
  mailConnectionIds: Type.Array(Type.String({ minLength: 1, maxLength: 200 }), {
    maxItems: 20,
  }),
  allowedDomains: Type.Array(Type.String({ minLength: 1, maxLength: 500 }), {
    maxItems: 50,
  }),
  pollIntervalMinutes: Type.Integer({ minimum: 5, maximum: 1440 }),
  validDays,
});

export function createPrepareAiNativeLoopTools(input: {
  conversationId: string;
  proposals: AgentTaskProposalService;
  approvals: ApprovalManager;
  resumes?: ResumePublicationGateway;
  inboxSignals?: InboxSignalController;
}): AgentTool[] {
  return [
    {
      name: "prepare_resume_job_loop",
      label: "准备自动找岗任务",
      description:
        "用一份已保存且质量通过的简历，在公司的公开招聘页自动找岗、比对并填好申请。" +
        "只显示确认卡，用户点开始后才运行；提交申请永远由用户自己点。",
      parameters: resumeJobParameters,
      executionMode: "sequential",
      execute: async (_id, value) => {
        const loop = value as Omit<ResumeJobLoopInput, "conversationId">;
        await validateResume(input.resumes, loop);
        return prepare(input, resumeJobLoopTemplate({
          conversationId: input.conversationId, ...loop,
        }));
      },
    },
    {
      name: "prepare_mail_schedule_loop",
      label: "准备收件箱定期检查",
      description:
        "定期检查求职邮件，认出面试、笔试、录用和拒信，逐条请用户确认后更新投递和面试。" +
        "只显示确认卡，用户点开始后才读取邮件。",
      parameters: mailScheduleParameters,
      executionMode: "sequential",
      execute: async (_id, value) => {
        const loop = value as Omit<MailScheduleLoopInput, "conversationId">;
        await validateConnections(input.inboxSignals, loop.mailConnectionIds);
        return prepare(input, mailScheduleLoopTemplate({
          conversationId: input.conversationId, ...loop,
        }));
      },
    },
  ];
}

async function validateResume(
  resumes: ResumePublicationGateway | undefined,
  input: Omit<ResumeJobLoopInput, "conversationId">,
): Promise<void> {
  if (!resumes) throw new Error("现在读不到已保存的简历，请稍后再试");
  const resume = await resumes.getResume(input.resumeId);
  if (resume.status !== "active" || resume.qualityStatus !== "passed" ||
      resume.title !== input.resumeTitle || resume.contentHash !== input.resumeContentHash) {
    throw new Error("这份简历已归档、未达标或内容有变化，请重新选一份");
  }
}

async function validateConnections(
  inbox: InboxSignalController | undefined,
  ids: string[],
): Promise<void> {
  if (!ids.length) return;
  if (!inbox) throw new Error("现在读不到邮箱连接，请稍后再试");
  const available = new Set((await inbox.listConnections()).map((item) => item.id));
  if (ids.some((id) => !available.has(id))) {
    throw new Error("有的邮箱已断开，请重新选择");
  }
}

async function prepare(
  input: {
    proposals: AgentTaskProposalService;
    approvals: ApprovalManager;
  },
  delegation: Parameters<AgentTaskProposalService["prepare"]>[0],
) {
  const proposal = input.proposals.prepare(delegation);
  const approval = await input.approvals.request(
    createAgentTaskApprovalDraft(proposal), { proposalId: proposal.id },
  );
  return {
    content: [{ type: "text" as const, text: JSON.stringify({
      proposalId: proposal.id,
      approvalRequestId: approval.id,
      instruction: "确认卡已显示，等用户点开始；不要重复创建。",
    }) }],
    details: { proposal, approvalRequestId: approval.id },
  };
}
