import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../../approvals/approval-manager.js";
import {
  createResumeUploadApprovalDraft, type ChosenResumeKind, type ChosenResumeSource,
  type ChosenResumeSources,
} from "../../browser/resume-upload-approval.js";
import type { BrowserPageOperator } from "../../browser/types.js";
import { preflightWriteAccess } from "./write-tool-helpers.js";

const fillId = Type.String({
  minLength: 1, maxLength: 200,
  description: "browser_tag_elements 返回的 inputType=file 元素的 fillId。",
});
const library = Type.Object({ resumeId: Type.String({ minLength: 1, maxLength: 200 }), fillId });
const original = Type.Object({ fileId: Type.String({ minLength: 1, maxLength: 100 }), fillId });

const AFTER = "调用后会显示确认卡（文件名、网站、文件栏），用户接受后才上传；不会提交申请。需已授予浏览器写权限。";

/** Puts a resume the user chose into a file field, after a card that names both. */
export function createResumeUploadTools(
  operator: BrowserPageOperator, approvals: ApprovalManager, sources: ChosenResumeSources,
): AgentTool[] {
  return [
    ...(sources.library ? [{
      name: "browser_upload_library_resume",
      label: "上传简历库里的简历",
      description: "把用户指定的一份简历库简历导出为 PDF，放进当前网页的文件栏。resumeId 来自 list_resumes，" +
        "未达标或超过一页的也可以，确认卡会写明页数和未达标原因，由用户决定；已归档的不行。" +
        `用户没有指定时先问用哪一份。${AFTER}`,
      parameters: library,
      executionMode: "sequential" as const,
      execute: async (_id: string, value: unknown) => {
        const input = value as { resumeId: string; fillId: string };
        return request(operator, approvals, sources.library!, "library", input.resumeId, input.fillId);
      },
    }] : []),
    ...(sources.original ? [{
      name: "browser_upload_delivery_resume",
      label: "上传用户原始简历",
      description: "把用户指定的一份原始简历原样放进当前网页的文件栏。fileId 来自 " +
        `list_delivery_resume_files；不向模型暴露本地路径。${AFTER}`,
      parameters: original,
      executionMode: "sequential" as const,
      execute: async (_id: string, value: unknown) => {
        const input = value as { fileId: string; fillId: string };
        return request(operator, approvals, sources.original!, "original", input.fileId, input.fillId);
      },
    }] : []),
  ];
}

async function request(
  operator: BrowserPageOperator, approvals: ApprovalManager, source: ChosenResumeSource,
  kind: ChosenResumeKind, id: string, field: string,
) {
  preflightWriteAccess(operator);
  const target = operator.activeWriteTarget?.() ?? null;
  if (!target?.origin) throw new Error("当前没有可上传的网页");
  const file = await source.describe(id);
  const payload = {
    ...file, kind, id, fillId: field, tabId: target.tabId, origin: target.origin,
    fieldLabel: await operator.readFileFieldLabel?.(field) ?? "文件附件",
  };
  const approval = await approvals.request(createResumeUploadApprovalDraft(payload), payload);
  const details = {
    approvalRequestId: approval.id, filename: file.filename, fieldLabel: payload.fieldLabel,
    ...(file.pageCount ? { pageCount: file.pageCount } : {}),
    ...(file.shortfalls?.length ? { belowStandard: file.shortfalls } : {}),
    instruction: "上传确认卡已显示，文件还没有上传。停止调用工具并等待用户决定；" +
      "托管任务中调用 task_need_user(reason=approval)。不要重复发起。",
  };
  return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
}
