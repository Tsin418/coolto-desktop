import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { ApplicationProposalService } from
  "../desktop/main/application-library/application-proposal-service.js";
import { normalizeJdSourceUrl } from "../jd/source.js";
import { createApplicationRecordApprovalDraft } from "../tracker/application-record-approval.js";
import { APPLICATION_DELIVERY_METHODS } from "../tracker/delivery-method.js";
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

const text = (maxLength: number, description: string) =>
  Type.Optional(Type.String({ minLength: 1, maxLength, description }));
const parameters = Type.Object({
  jdId: text(100, "search_jds 返回的岗位 ID；没有保存过这个岗位时不填"),
  companyName: text(300, "用户投的公司；没有 jdId，或保存的岗位没有写公司时必填"),
  roleName: text(300, "用户投的岗位名称；没有 jdId 时必填"),
  resumeId: text(100, "list_resumes 返回的简历 ID；与 resumeFileId 二选一"),
  resumeFileId: text(100, "list_delivery_resume_files 返回的原始文件 ID；与 resumeId 二选一"),
  appliedAt: text(40, "用户说的投递日期 2026-12-21，或带时刻 2026-12-21T15:30；用户没有说时不填，按现在记录"),
  deliveryMethod: Type.Optional(Type.Union(
    APPLICATION_DELIVERY_METHODS.map((value) => Type.Literal(value)),
    { description: "网页表单、招聘平台里直接沟通、邮件、内推、猎头、线下或其他方式；用户没有说时不填" },
  )),
  contact: text(300, "用户说的联系人：招聘方、猎头或内推人"),
  referralCode: text(100, "用户说的内推码"),
  targetUrl: text(4_096, "用户给出的岗位链接"),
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
      "也不会向招聘方发送任何内容。先用 search_jds 查找岗位；没有保存过时只填公司和岗位名就行，" +
      "宿主会同时建好这个岗位，不要为此向用户要岗位描述。" +
      "简历只填用户说实际投出的那一份；用户没有说或没有用到简历时留空，不要猜，也不必为此追问。",
    parameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const job = value.jdId
        ? (await proposals.references()).jds.find((item) => item.id === value.jdId) : undefined;
      if (value.jdId && !job) throw new Error("这个岗位不存在，请先用 search_jds 查找");
      const companyName = job?.company ?? value.companyName?.trim();
      if (!companyName) throw new Error("还不知道是哪家公司，请先问用户投的是哪家公司");
      const roleName = job?.title ?? value.roleName?.trim();
      if (!roleName) throw new Error("还不知道是什么岗位，请先问用户投的是什么岗位");
      const appliedAt = appliedInstant(value.appliedAt);
      const deliveryMethod = value.deliveryMethod ?? "manual";
      const contact = value.contact?.trim() || undefined;
      const referralCode = value.referralCode?.trim() || undefined;
      const targetUrl = normalizeJdSourceUrl(value.targetUrl);
      const view = await proposals.prepareCreate({
        jdId: job?.id ?? null, resumeId: value.resumeId ?? null, resumeFileId: value.resumeFileId ?? null,
        companyName, roleName, deliveryMethod, appliedAt, source: "manual", targetUrl,
        ...contact ? { contact } : {}, ...referralCode ? { referralCode } : {},
      });
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const approval = await approvals.request(createApplicationRecordApprovalDraft(view, {
        appliedAt: wallTimeOf(appliedAt, zone).replace("T", " "), deliveryMethod, contact, referralCode, targetUrl,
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
