import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ExperienceReader, UserProfileReader } from "../../api/types.js";
import { ApprovalManager } from "../../approvals/approval-manager.js";
import {
  createExperienceImportApprovalDraft,
  createExperienceImportApprovalPayload,
} from "../../import/approval-draft.js";
import { findCandidateDuplicates } from "../../import/duplicate-checker.js";
import { ImportSources } from "../../import/import-source.js";
import { ExperienceImportProposalStore } from "../../import/proposal-store.js";
import { normalizeImportCandidate } from "../../import/validation.js";
import { normalizeProfileImport, type ParsedProfileImport } from "../../profile/import-normalizer.js";
import { importCandidateSchema } from "./candidate-schema.js";
import { parsedProfileSchema } from "./profile-schema.js";

const parameters = Type.Object({
  sourceType: Type.Union([Type.Literal("text"), Type.Literal("file")]),
  fileId: Type.Optional(
    Type.String({
      description: "来自附件时必填：附件说明或 parse_selected_file 给出的 fileId。宿主据此一起保存简历原件。",
      maxLength: 100,
    }),
  ),
  sourceLabel: Type.Optional(
    Type.String({
      description: "来源说明，例如粘贴文本或附件文件名。",
      maxLength: 300,
    }),
  ),
  candidates: Type.Array(importCandidateSchema, {
    minItems: 1,
    maxItems: 50,
  }),
  profile: Type.Optional(parsedProfileSchema),
});

const FILE_GONE = "这个附件已经不在对话里，原件不会随这张卡保存。告诉用户：要连原件一起存，请重新添加文件。";
const CHECK = "proposal.notInFile 列出了原文件里没有的数字或日期。不是用户本人要求改的，就按原文改正，再调用一次本工具。";

export function createPrepareExperienceImportTool(
  reader: ExperienceReader,
  profiles: UserProfileReader | undefined,
  proposalStore: ExperienceImportProposalStore,
  approvalManager: ApprovalManager,
  sources = new ImportSources(),
): AgentTool<typeof parameters> {
  return {
    name: "prepare_experience_import",
    label: "准备经历导入",
    description:
      "把一份简历一次放进来：附件被识别为简历（kind=resume），或用户要求从附件、文本导入时，在取得正文后调用一次本工具；不得由模型自行生成审批内容。把正文解析为个人资料字段和全部经历候选，宿主发出一张待决策卡片，本工具不会写入。来自附件时带上 fileId：用户接受后，简历原件会一起存为可直接投递的原始简历，不要再调用 save_selected_file_as_delivery_resume。姓名只能来自正文，绝不能从文件名、来源说明或登录账号猜测。不能确定的字段不传；低置信度字段必须标为 low。经历必须提取原文中的每条独立经历，保留事实和指标，禁止编造。用户要求修改预览时，用完整修正后的数据再调用一次本工具。",
    parameters,
    execute: async (_toolCallId, params, signal) => {
      const normalized = params.candidates.map((candidate, index) =>
        normalizeImportCandidate(
          {
            ...candidate,
            ...(candidate.resumeSection
              ? {
                  resumeSectionKey: candidate.resumeSection.key,
                  resumeSectionLabel: candidate.resumeSection.label,
                }
              : {}),
            tags: candidate.tags ?? [],
          },
          `candidate-${index + 1}`,
        ),
      );
      const duplicates = await findCandidateDuplicates(
        reader,
        normalized,
        signal,
      );
      const profileFields = await prepareProfileFields(profiles, params.profile);
      const source = params.sourceType === "file" || params.fileId
        ? await sources.read(params.fileId, [params.profile?.phone?.value, params.profile?.contactEmail?.value]) : undefined;
      const proposal = proposalStore.create(
        source ? "file" : params.sourceType,
        normalized,
        duplicates,
        source?.filename ?? params.sourceLabel,
        profileFields,
        source,
      );
      const approval = await approvalManager.request(
        createExperienceImportApprovalDraft(proposal),
        createExperienceImportApprovalPayload(proposal),
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              proposal,
              approvalRequestId: approval.id,
              ...(params.fileId && !source ? { fileNotKept: FILE_GONE } : {}),
              ...(proposal.notInFile ? { check: CHECK } : {}),
              instruction:
                "宿主已显示带保存、拒绝和“我想改一下”按钮的待决策卡片，卡片列出了全部内容。用一两句话请用户核对，不要重复列出内容，也不要要求用户输入确认短语。",
            }),
          },
        ],
        details: proposal,
      };
    },
  };
}

async function prepareProfileFields(
  profiles: UserProfileReader | undefined,
  input: ParsedProfileImport | undefined,
): Promise<ReturnType<typeof normalizeProfileImport>> {
  if (!input) return [];
  if (!profiles) throw new Error("个人资料读取服务不可用");
  const profile = await profiles.getUserProfile();
  const current = {
    fullName: profile.fullName, phone: profile.phone,
    contactEmail: profile.contactEmail, location: profile.location,
    linkedinUrl: profile.linkedinUrl, githubUrl: profile.githubUrl,
    personalWebsite: profile.personalWebsite,
  };
  return normalizeProfileImport(current, input);
}
