import type { ApprovalDraft } from "../approvals/types.js";
import { experienceFieldLabel } from "../experience/experience-kind.js";
import type {
  ExperienceImportCandidate,
  ExperienceImportProposal,
} from "./types.js";
import type { ResumeContactField } from "../resume/contracts/profile-contact.js";

export const EXPERIENCE_IMPORT_ACTION_TYPE = "experience.import";
export const EXPERIENCE_IMPORT_APPROVAL_SCOPE = "experience.import";

export interface ExperienceImportApprovalPayload {
  proposalId: string;
}

export function createExperienceImportApprovalDraft(
  proposal: ExperienceImportProposal,
): ApprovalDraft {
  const pending = proposal.candidates.filter(
    (item) => item.selected && !item.savedExperienceId,
  );
  const duplicates = proposal.candidates.filter(
    (item) => item.duplicateOf !== undefined,
  );
  const nothingNew = !pending.length && duplicates.length > 0 && !proposal.profileFields.length;

  return {
    actionType: EXPERIENCE_IMPORT_ACTION_TYPE,
    scopeKey: EXPERIENCE_IMPORT_APPROVAL_SCOPE,
    risk: "write",
    title: nothingNew ? "这些经历已在经历仓库里" : proposal.profileFields.length
      ? `导入个人资料与 ${pending.length} 条经历`
      : `写入 ${pending.length} 条经历`,
    description: nothingNew
      ? "没有新的经历要保存。要更新已有的经历，请在经历仓库里修改，或直接告诉我。"
      : "接受后会保存到本机经历库。",
    preview: {
      summary: [
        { label: "待写入", value: `${pending.length} 条` },
        { label: "疑似重复", value: `${duplicates.length} 条` },
        {
          label: "来源",
          value: proposal.sourceLabel ?? proposal.sourceType,
        },
      ],
      // A retry after a partial failure offers neither already-saved candidates
      // nor ones the user declined; duplicates stay listed as skipped.
      items: proposal.candidates.filter((item) =>
        !item.savedExperienceId && (item.selected || item.duplicateOf)).map((item) => ({
        id: item.candidate.clientId,
        title: item.candidate.title,
        description: item.candidate.content,
        fields: candidateFields(item.candidate),
        ...(!item.selected && item.duplicateOf
          ? {
              warning:
                `已跳过：经历仓库里已有“${item.duplicateOf.title}”，类别、组织、角色和时间都相同`,
            }
          : {}),
      })),
      ...(proposal.profileFields.length
        ? { profileFields: proposal.profileFields.map((field) => ({
          ...field, label: profileFieldLabel(field.field),
        })) }
        : {}),
    },
  };
}

export function createExperienceImportApprovalPayload(
  proposal: ExperienceImportProposal,
): ExperienceImportApprovalPayload {
  return {
    proposalId: proposal.id,
  };
}

function profileFieldLabel(field: ResumeContactField): string {
  return {
    fullName: "姓名", phone: "电话", contactEmail: "简历联系邮箱",
    location: "所在地", linkedinUrl: "LinkedIn", githubUrl: "GitHub",
    personalWebsite: "个人网站",
  }[field];
}

function candidateFields(
  candidate: ExperienceImportProposal["candidates"][number]["candidate"],
) {
  return [
    { label: "类别", value: candidate.category },
    ...(candidate.organization
      ? [{ label: experienceFieldLabel(candidate.category, "organization"), value: candidate.organization }]
      : []),
    ...(candidate.role
      ? [{ label: experienceFieldLabel(candidate.category, "role"), value: candidate.role }] : []),
    ...(candidate.startDate
      ? [{ label: "开始", value: candidate.startDate }]
      : []),
    ...(candidate.endDate
      ? [{ label: "结束", value: candidate.endDate }]
      : []),
  ];
}
