import type { ApprovalDraft } from "../approvals/types.js";
import { experienceFieldLabel } from "../experience/experience-kind.js";
import { MAX_DELIVERY_RESUME_FILES } from "../delivery-resume-files/limits.js";
import type { ImportOriginalState } from "./import-source.js";
import type { NotInFile } from "./source-check.js";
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
  const notInFile = (proposal.notInFile ?? []).filter(({ title }) => pending.some(({ candidate }) => candidate.title === title));
  const nothingNew = !pending.length && duplicates.length > 0 && !proposal.profileFields.length;
  const onlyOriginal = nothingNew && proposal.original === "new";

  return {
    actionType: EXPERIENCE_IMPORT_ACTION_TYPE,
    scopeKey: EXPERIENCE_IMPORT_APPROVAL_SCOPE,
    risk: "write",
    title: onlyOriginal ? "保存原始简历" : nothingNew ? "这些经历已在经历仓库里" : proposal.profileFields.length
      ? pending.length ? `导入个人资料与 ${pending.length} 条经历` : "导入个人资料"
      : `写入 ${pending.length} 条经历`,
    description: onlyOriginal ? "这些经历已在经历仓库里，这次只保存原件，内容不改动。" : nothingNew
      ? "没有新的经历要保存。要更新已有的经历，请在经历仓库里修改，或直接告诉我。"
      : proposal.original === "new"
        ? !pending.length ? "接受后会保存到本机：原件和个人信息。原件不改动，可以直接拿去投。"
          : !proposal.profileFields.length ? "接受后会保存到本机：原件和经历。原件不改动，可以直接拿去投。"
          : "接受后会保存到本机：原件、个人信息和经历。原件不改动，可以直接拿去投。"
        : "接受后会保存到本机经历库。",
    preview: {
      summary: [
        { label: "待写入", value: `${pending.length} 条` },
        { label: "疑似重复", value: `${duplicates.length} 条` },
        {
          label: "来源",
          value: proposal.sourceLabel ?? proposal.sourceType,
        },
        // The warning stands at the end of a long card; the reader needs to know it before the text.
        ...(proposal.recognized ? [{ label: "文字", value: "本机识别，请核对" }] : []),
        ...(notInFile.length ? [{ label: "数字和日期", value: "有的不在原文件里，请核对" }] : []),
        ...(proposal.original ? [{ label: "原件", value: ORIGINAL_TEXT[proposal.original] }] : []),
      ],
      ...warningsOf(proposal, notInFile),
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

const ORIGINAL_TEXT: Record<ImportOriginalState, string> = {
  new: "保存为原始简历",
  stored: "已在原始简历里，不重复保存",
  full: `原始简历已满 ${MAX_DELIVERY_RESUME_FILES} 份，这次不保存`,
};

function warningsOf(proposal: ExperienceImportProposal, notInFile: readonly NotInFile[]): { warnings?: string[] } {
  const warnings = [
    ...(proposal.recognized ? ["这份文件的文字由本机识别，可能有错字。请核对姓名、电话、日期和数字。"] : []),
    ...notInFile.map(({ title, values }) => `“${title}”里有原文件中没有的数字或日期，请核对：${values.join(", ")}`),
    ...(proposal.incomplete ? ["有的页面是图片，没有识别出文字，内容可能不全。"] : []),
  ];
  return warnings.length ? { warnings } : {};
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
