import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import {
  createSubmissionApprovalDraft,
  createSubmissionReceiptConfirmationDraft,
} from "../agent-task/submission-approval.js";
import type { BrowserFieldWriteRecord } from "../browser/types.js";
import type { ApplicationSubmissionService } from "../desktop/main/agent-task/application-submission-service.js";

const prepareParameters = Type.Object({
  jdId: Type.String({ minLength: 1, maxLength: 200 }),
  resumeId: Type.String({ minLength: 1, maxLength: 200 }),
  targetUrl: Type.String({ minLength: 1, maxLength: 4096 }),
  submitFillId: Type.String({ minLength: 1, maxLength: 200 }),
});
const syncParameters = Type.Object({
  receiptId: Type.String({ minLength: 1, maxLength: 200 }),
});

export function createApplicationSubmissionTools(
  service: ApplicationSubmissionService,
  approvals: ApprovalManager,
  filled: () => readonly BrowserFieldWriteRecord[] = () => [],
): AgentTool[] {
  return [
    {
      name: "prepare_application_submission",
      label: "请用户核对并提交申请",
      description:
        "申请表填好后，把这个岗位、这份简历和当前页面交给用户核对并由用户自己点提交；" +
        "已有投递记录或未核对的投递时会拒绝。不会点击提交。",
      parameters: prepareParameters,
      executionMode: "sequential",
      execute: async (_id, input) => {
        const intent = await service.prepare(input as never);
        const approval = await approvals.request(
          createSubmissionApprovalDraft(intent, filled()), { intentId: intent.id },
        );
        return {
          content: [{ type: "text", text: JSON.stringify({
            intentId: intent.id,
            approvalRequestId: approval.id,
            expiresAt: intent.expiresAt,
            instruction: "确认卡已显示。调用 task_need_user(reason=approval) 等待决定；" +
              "收到 approval.accepted 后不要改动这个页面：请用户在浏览器里点提交，" +
              "再到任务页选择「已投递」或「标记为未投递」。approval.rejected 必须跳过。",
          }) }],
          details: { intent, approvalRequestId: approval.id },
        };
      },
    },
    {
      name: "sync_submission_receipt",
      label: "把投递回执写入 Tracker",
      description:
        "当站点投递已发生但 Tracker 写入失败时，重新写入已确认的投递记录。" +
        "不会再次点击站点提交。",
      parameters: syncParameters,
      executionMode: "sequential",
      execute: async (_id, input) => {
        const receipt = await service.syncReceipt(
          (input as { receiptId: string }).receiptId,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(receipt) }],
          details: receipt,
        };
      },
    },
    {
      name: "confirm_submission_receipt",
      label: "确认待核验投递",
      description:
        "仅在用户明确确认不确定的站点结果后，将既有本地 SubmissionReceipt 关联到唯一" +
        " Tracker Application；不会再次点击站点提交。",
      parameters: syncParameters,
      executionMode: "sequential",
      execute: async (_id, input) => {
        const receiptId = readReceiptId(input);
        const authority = await service.assertReceiptAuthority(receiptId);
        const approvalPayload = { receiptId, taskId: authority.taskId };
        const approval = await approvals.request(
          createSubmissionReceiptConfirmationDraft(receiptId, authority.submission), approvalPayload,
        );
        return {
          content: [{ type: "text", text: JSON.stringify({
            receiptId,
            approvalRequestId: approval.id,
            instruction: "待核验投递确认卡已显示；只有用户接受后才创建 Tracker Application。",
          }) }],
          details: { receiptId, taskId: authority.taskId, approvalRequestId: approval.id },
        };
      },
    },
  ];
}
function readReceiptId(input: unknown): string {
  if (input === null || typeof input !== "object") {
    throw new Error("SubmissionReceipt 参数无效");
  }
  const value = Reflect.get(input, "receiptId");
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("SubmissionReceipt 参数无效");
  }
  return value;
}
