import type { ApprovalDraft, ApprovalRequest } from "../../approvals/types.js";
import type { ExperienceWriteProposal } from "../../experience/maintenance-types.js";
import {
  createExperienceSyncPayload,
  RESUME_EXPERIENCE_SYNC_ACTION_TYPE,
} from "./experience-sync-approval.js";
import type { ResumeExperienceSyncProposalPort } from "./experience-sync-port.js";

export interface UnverifiedFactApprovalPorts {
  proposals: ResumeExperienceSyncProposalPort;
  approvals: {
    request(draft: ApprovalDraft, payload: unknown): Promise<ApprovalRequest>;
  };
}

/**
 * Facts the host could not find in what the user typed are not user-provided material: they
 * reach the Experience, and through it the resume, only after the user accepts this card.
 */
export async function requestUnverifiedFactApproval(input: {
  experienceId: string;
  facts: readonly string[];
  /** The body the resume workspace was built from; the proposal always uses the current one. */
  knownContent: string;
  ports: UnverifiedFactApprovalPorts;
}): Promise<ApprovalRequest> {
  const { proposals, approvals } = input.ports;
  const proposal = await prepareAppend(input, input.knownContent);
  try {
    return await approvals.request(
      approvalDraft(proposal, input.facts),
      createExperienceSyncPayload([proposal]),
    );
  } catch (error) {
    proposals.discard(proposal.id);
    throw error;
  }
}

async function prepareAppend(
  input: { experienceId: string; facts: readonly string[]; ports: UnverifiedFactApprovalPorts },
  knownContent: string,
  retried = false,
): Promise<ExperienceWriteProposal> {
  const { proposals } = input.ports;
  const added = input.facts.filter((fact) => !knownContent.includes(fact));
  if (!added.length) {
    throw new Error(
      "这些事实已在经历正文中；请对同一目标重新调用 create_resume_workspace 读取最新正文",
    );
  }
  const proposal = await proposals.prepareUpdate(input.experienceId, {
    content: [knownContent.trimEnd(), ...added].filter(Boolean).join("\n"),
    revisionSource: "app_generated",
  });
  const current = proposal.current?.content ?? "";
  if (current === knownContent) return proposal;
  proposals.discard(proposal.id);
  if (retried) throw new Error(`经历 ${input.experienceId} 正在变化，请重新读取后再提交补充事实`);
  return prepareAppend(input, current, true);
}

function approvalDraft(
  proposal: ExperienceWriteProposal,
  facts: readonly string[],
): ApprovalDraft {
  return {
    actionType: RESUME_EXPERIENCE_SYNC_ACTION_TYPE,
    scopeKey: "resume-experience-sync",
    risk: "write",
    title: "确认补充事实",
    description:
      "以下内容没有在你本轮消息中逐字出现。接受后会追加到对应经历，并可用于简历；拒绝则不会写入经历或简历。",
    preview: {
      summary: [{ label: "待更新经历", value: "1 条" }],
      items: [{
        title: proposal.current?.title ?? proposal.experienceId,
        description: facts.join("\n"),
      }],
    },
  };
}
