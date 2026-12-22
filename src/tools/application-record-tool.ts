import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { ApplicationProposalService } from
  "../desktop/main/application-library/application-proposal-service.js";
import { createApplicationRecordApprovalDraft } from "../tracker/application-record-approval.js";
import { resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import type { CapabilityAgentTool } from "./tool-capabilities.js";

type Proposals = Pick<ApplicationProposalService, "references" | "prepareCreate">;

export interface ApplicationRecordToolDependencies {
  applicationProposals?: ApplicationProposalService;
  approvalManager?: ApprovalManager;
}

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/u;
/** The field holds a moment; a day alone is kept as its middle, and the card shows it. */
const NOON = "T12:00";

const id = (description: string) => Type.String({ minLength: 1, maxLength: 100, description });
const parameters = Type.Object({
  jdId: id("search_jds 返回的岗位 ID"),
  resumeId: Type.Optional(id("list_resumes 返回的简历 ID；与 resumeFileId 二选一")),
  resumeFileId: Type.Optional(id("list_delivery_resume_files 返回的原始文件 ID；与 resumeId 二选一")),
  companyName: Type.Optional(Type.String({
    minLength: 1, maxLength: 300, description: "只在保存的岗位没有写公司时填写，必须是用户说的公司",
  })),
  appliedAt: Type.Optional(Type.String({
    maxLength: 40, description: "用户说的投递日期 2026-12-21，或带时刻 2026-12-21T15:30；用户没有说时不填，按现在记录",
  })),
  deliveryMethod: Type.Optional(Type.Union([
    Type.Literal("form_fill"), Type.Literal("email_fill"), Type.Literal("manual"), Type.Literal("other"),
  ], { description: "网页表单、邮件或其他方式；用户没有说时不填" })),
});

export function createApplicationRecordTools(
  { applicationProposals, approvalManager }: ApplicationRecordToolDependencies,
): AgentTool[] {
  return applicationProposals && approvalManager
    ? [createTool(applicationProposals, approvalManager)] : [];
}

function createTool(proposals: Proposals, approvals: ApprovalManager): CapabilityAgentTool {
  const tool: AgentTool<typeof parameters> = {
    name: "prepare_application_record",
    label: "准备记录投递",
    description:
      "用户说自己已经投递了某个岗位、要求记下来时，准备一条投递记录并显示确认卡；用户接受前不写入，" +
      "也不会向招聘方发送任何内容。岗位必须已经保存：先用 search_jds 查找，没有时请用户提供岗位描述并先保存。" +
      "简历必须是用户说实际投出的那一份，不清楚时先问，不要替用户选择。",
    parameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const job = (await proposals.references()).jds.find((item) => item.id === value.jdId);
      if (!job) throw new Error("这个岗位不存在，请先用 search_jds 查找");
      const companyName = job.company ?? value.companyName?.trim();
      if (!companyName) throw new Error("保存的岗位没有写公司，请先问用户投的是哪家公司");
      const appliedAt = appliedInstant(value.appliedAt);
      const deliveryMethod = value.deliveryMethod ?? "manual";
      const view = await proposals.prepareCreate({
        jdId: job.id, resumeId: value.resumeId ?? null, resumeFileId: value.resumeFileId ?? null,
        companyName, roleName: job.title, deliveryMethod, appliedAt, source: "manual",
      });
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const approval = await approvals.request(createApplicationRecordApprovalDraft(view, {
        appliedAt: wallTimeOf(appliedAt, zone).replace("T", " "), deliveryMethod,
      }), { proposalId: view.id });
      const details = {
        approvalRequestId: approval.id, alreadyRecorded: view.duplicate?.count ?? 0,
        instruction: "确认卡已显示，等待用户确认。不要声称已经记录。",
      };
      return { content: [{ type: "text", text: JSON.stringify(details) }], details };
    },
  };
  return {
    ...tool,
    // No task can be granted this scope: only the user, in a chat, says what they sent.
    capability: {
      sideEffect: "reversible", risk: "R1", requiredScopes: ["tracker.application.chat_record"],
      concurrency: "sequential", idempotency: "request_key", evidence: "none",
      requiresFreshObservation: false, unattendedAllowed: false,
    },
  } as CapabilityAgentTool;
}

function appliedInstant(value: string | undefined): string {
  if (!value) return new Date().toISOString();
  const day = value.trim();
  const now = Date.now();
  const time = resolveInstant(DAY_ONLY.test(day) ? `${day}${NOON}` : day);
  if (!Number.isFinite(time)) throw new Error("投递时间无效，请用 2026-12-21 或 2026-12-21T15:30");
  if (time <= now) return new Date(time).toISOString();
  // Noon of today may still lie ahead in the morning.
  if (DAY_ONLY.test(day) && resolveInstant(`${day}T00:00`) <= now) return new Date(now).toISOString();
  throw new Error("投递时间还没有到，请核对日期");
}
