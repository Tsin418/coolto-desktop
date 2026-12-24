import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { TrackerChatRecords } from "../desktop/main/mail-connections/tracker-chat-records.js";
import { createChatReminderApprovalDraft } from "../inbox-signals/tracker-chat-approval.js";
import type { CapabilityAgentTool } from "./tool-capabilities.js";
import { chatTrackerCapability, toolResult } from "./tracker-chat-capability.js";

const parameters = Type.Object({
  applicationRef: Type.String({ minLength: 1, maxLength: 40 }),
  title: Type.String({ minLength: 1, maxLength: 200, description: "到时间要做的事，简短，如“给 HR 回邮件”" }),
  remindAt: Type.String({ minLength: 1, maxLength: 40, description: "本机时间 2026-12-28T15:00；用户没说几点时只写日期，按 9 点提醒" }),
  timeQuote: Type.Optional(Type.String({
    minLength: 1, maxLength: 200, description: "用户说时间的原话，逐字；按面试时间推算的提醒不填",
  })),
  interviewRef: Type.Optional(Type.String({ minLength: 1, maxLength: 40, description: "和某一轮面试有关时填写" })),
});

export function createTrackerReminderTool(records: TrackerChatRecords, approvals: ApprovalManager): CapabilityAgentTool {
  const tool: AgentTool<typeof parameters> = {
    name: "prepare_application_reminder",
    label: "准备求职提醒",
    description:
      "用户要求到时候提醒做某件求职相关的事时，给一条投递准备一条提醒并显示确认卡；用户接受前不写入。" +
      "先用 search_tracked_applications 找到投递；同一件事已有提醒时不要重复添加。",
    parameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const view = await records.prepareReminder(value);
      const approval = await approvals.request(createChatReminderApprovalDraft(view), { proposalId: view.id });
      return toolResult({
        approvalRequestId: approval.id, remindAt: view.remindText,
        instruction: "确认卡已显示，等待用户确认。不要声称已经设好。",
      });
    },
  };
  return { ...tool, capability: chatTrackerCapability("tracker.chat_reminder", "reversible") } as CapabilityAgentTool;
}
