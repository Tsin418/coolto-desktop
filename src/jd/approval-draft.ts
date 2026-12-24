import type { ApprovalDraft } from "../approvals/types.js";
import { namesCompany } from "./duplicates.js";
import type { JdProposal, JdSaveApprovalPayload, JdSaveSeveralPayload } from "./types.js";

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
const GIST_LENGTH = 90;

/** One card for everything the user has not decided on; several jobs are ticked one by one. */
export function jdSaveCard(jobs: readonly JdProposal[]): [ApprovalDraft, JdSaveApprovalPayload | JdSaveSeveralPayload] {
  const [only, ...others] = jobs;
  if (!only) throw new Error("没有待确认的岗位");
  if (!others.length) return [createJdSaveApprovalDraft(only), createJdSaveApprovalPayload(only)];
  return [severalJobsDraft(jobs), { jobs: jobs.map((job) => createJdSaveApprovalPayload(job)) }];
}

function severalJobsDraft(jobs: readonly JdProposal[]): ApprovalDraft {
  return {
    actionType: JD_SAVE_ACTION_TYPE,
    scopeKey: JD_SAVE_APPROVAL_SCOPE,
    risk: "write",
    title: "保存多个岗位",
    description: "勾选的岗位会保存到这台电脑上的求职仓库，没有勾选的不保存。",
    preview: {
      summary: [],
      items: jobs.map((job) => ({
        id: job.id,
        title: job.title,
        ...(job.requirements.length ? { description: gistOf(job) } : {}),
        fields: [
          ...namedCompany(job),
          ...(job.location ? [{ label: "地点", value: job.location }] : []),
          ...savedBefore(job),
          { label: "要求数量", value: `${job.requirements.length} 条` },
        ],
        // Saving it again is possible, but not what most people want.
        ...(job.duplicate ? { selectedByDefault: false } : {}),
      })),
    },
  };
}

function gistOf(job: JdProposal): string {
  const text = job.requirements.slice(0, 3).map((item) => item.text.replace(/[;；。.\s]+$/u, "")).join("；");
  return text.length > GIST_LENGTH ? `${text.slice(0, GIST_LENGTH)}…` : text;
}

/** The Agent may know the company from elsewhere, or have guessed; it goes into every application. */
function namedCompany({ company, rawText }: JdProposal) {
  if (!company) return [];
  return [{ label: "公司", value: company },
    ...(namesCompany(rawText, company) ? [] : [{ label: "原文没有写这个公司名，请核对", value: company }])];
}

function savedBefore({ duplicate }: JdProposal) {
  return duplicate ? [{
    label: DUPLICATE_LABELS[duplicate.reason],
    value: [duplicate.title, duplicate.company].filter(Boolean).join(" · "),
  }] : [];
}

export function createJdSaveApprovalDraft(proposal: JdProposal): ApprovalDraft {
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
        ...namedCompany(proposal),
        ...(proposal.location
          ? [{ label: "地点", value: proposal.location }]
          : []),
        ...savedBefore(proposal),
        { label: "来源", value: sourceLabel(proposal) },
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
