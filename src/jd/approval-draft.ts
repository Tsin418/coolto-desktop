import type { ApprovalDraft } from "../approvals/types.js";
import type { JdProposal, JdSaveApprovalPayload } from "./types.js";

const SOURCE_LABELS = {
  manual: "手动录入",
  pasted: "粘贴内容",
  browser: "浏览器页面",
  imported: "文件导入",
} as const;

export const JD_SAVE_ACTION_TYPE = "jd.save";
export const JD_SAVE_APPROVAL_SCOPE = "jd.save";

export function createJdSaveApprovalDraft(
  proposal: JdProposal,
): ApprovalDraft {
  return {
    actionType: JD_SAVE_ACTION_TYPE,
    scopeKey: JD_SAVE_APPROVAL_SCOPE,
    risk: "write",
    title: "保存岗位描述",
    description:
      "接受后会保存到本机 JD 库（开源版不连接 Coolto 云）。",
    preview: {
      summary: [
        { label: "岗位", value: proposal.title },
        ...(proposal.company
          ? [{ label: "公司", value: proposal.company }]
          : []),
        { label: "来源", value: SOURCE_LABELS[proposal.sourceKind] },
        ...(proposal.sourceUrl
          ? [{ label: "来源 URL", value: proposal.sourceUrl }]
          : []),
        {
          label: "要求数量",
          value: `${proposal.requirements.length} 条`,
        },
      ],
      items: proposal.requirements.map((req) => ({
        title: req.text,
        fields: [
          { label: "分类", value: req.category },
          { label: "重要性", value: req.importance },
          ...(req.v2Importance
            ? [{ label: "v2 重要性", value: req.v2Importance }]
            : []),
        ],
      })),
    },
  };
}

export function createJdSaveApprovalPayload(
  proposal: JdProposal,
  idempotencyKey: string,
): JdSaveApprovalPayload {
  return {
    proposalId: proposal.id,
    rawText: proposal.rawText,
    title: proposal.title,
    company: proposal.company,
    targetRole: proposal.targetRole,
    sourceKind: proposal.sourceKind,
    sourceUrl: proposal.sourceUrl,
    requirements: structuredClone(proposal.requirements),
    idempotencyKey,
  };
}
