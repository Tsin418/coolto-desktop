import type { ApprovalDraft } from "../approvals/types.js";
import { namesCompany } from "./duplicates.js";
import type { JdProposal, JdSaveApprovalPayload } from "./types.js";

const SOURCE_LABELS = {
  manual: "手动录入",
  pasted: "粘贴内容",
  browser: "浏览器页面",
  imported: "文件导入",
} as const;

/** The label says why, so the value holds nothing but the user's own words. */
const DUPLICATE_LABELS = {
  same_text: "已有正文相同的岗位",
  same_url: "已有链接相同的岗位",
  same_title_company: "已有同公司同名的岗位",
} as const;

export const JD_SAVE_ACTION_TYPE = "jd.save";
export const JD_SAVE_APPROVAL_SCOPE = "jd.save";

/** `after`: the jobs that get their card once this one is decided. */
export function createJdSaveApprovalDraft(
  proposal: JdProposal,
  after: string[] = [],
): ApprovalDraft {
  return {
    actionType: JD_SAVE_ACTION_TYPE,
    scopeKey: JD_SAVE_APPROVAL_SCOPE,
    risk: "write",
    title: "保存岗位描述",
    description:
      "接受后保存到这台电脑上的求职仓库。",
    preview: {
      summary: [
        { label: "岗位", value: proposal.title },
        ...(proposal.company
          ? [{ label: "公司", value: proposal.company }]
          : []),
        // The Agent may know it from elsewhere, or have guessed; it goes into every application.
        ...(proposal.company && !namesCompany(proposal.rawText, proposal.company)
          ? [{ label: "原文没有写这个公司名，请核对", value: proposal.company }]
          : []),
        ...(proposal.location
          ? [{ label: "地点", value: proposal.location }]
          : []),
        ...(proposal.duplicate ? [{
          label: DUPLICATE_LABELS[proposal.duplicate.reason],
          value: [proposal.duplicate.title, proposal.duplicate.company].filter(Boolean).join(" · "),
        }] : []),
        { label: "来源", value: sourceLabel(proposal) },
        ...(proposal.sourceUrl
          ? [{ label: "来源 URL", value: proposal.sourceUrl }]
          : []),
        {
          label: "要求数量",
          value: `${proposal.requirements.length} 条`,
        },
        ...(after.length ? [{ label: "后面还有", value: after.join("、") }] : []),
      ],
      items: proposal.requirements.map((req) => ({
        title: req.text,
        fields: [
          { label: "分类", value: req.category },
          { label: "重要性", value: req.importance },
          ...(req.v2Importance
            ? [{ label: "要求程度", value: req.v2Importance }]
            : []),
        ],
      })),
    },
  };
}

/** `imported` covers both files and public links; only links carry a URL. */
function sourceLabel(proposal: JdProposal): string {
  return proposal.sourceKind === "imported" && proposal.sourceUrl
    ? "网页链接" : SOURCE_LABELS[proposal.sourceKind];
}

/** Saving the same proposal twice, after a failure or a crash, is one save. */
export function createJdSaveApprovalPayload(
  proposal: JdProposal,
  idempotencyKey = proposal.id,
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
    ...(proposal.location ? { location: proposal.location } : {}),
    idempotencyKey,
  };
}
