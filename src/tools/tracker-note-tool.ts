import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { TrackerChatRecords } from "../desktop/main/mail-connections/tracker-chat-records.js";
import { createChatNoteApprovalDraft } from "../inbox-signals/tracker-chat-approval.js";
import type { CapabilityAgentTool } from "./tool-capabilities.js";
import { chatTrackerCapability, toolResult } from "./tracker-chat-capability.js";

const parameters = Type.Object({
  applicationRef: Type.String({ minLength: 1, maxLength: 40 }),
  noteType: Type.Union([
    Type.Literal("general"), Type.Literal("interview"), Type.Literal("follow_up"), Type.Literal("company"),
  ], { description: "interview：面试准备或复盘；follow_up：和对方的沟通；company：公司信息；其他用 general" }),
  useLastReply: Type.Optional(Type.Boolean({
    description: "保存你刚写给用户的整段回答（面试准备、复盘整理）时用 true，不要在 content 里重写一遍",
  })),
  content: Type.Optional(Type.String({ minLength: 1, maxLength: 20_000, description: "用户说的情况，整理成笔记；不编造" })),
  interviewRef: Type.Optional(Type.String({ minLength: 1, maxLength: 40, description: "属于某一轮面试时填写" })),
});

export function createTrackerNoteTool(records: TrackerChatRecords, approvals: ApprovalManager): CapabilityAgentTool {
  const tool: AgentTool<typeof parameters> = {
    name: "prepare_application_note",
    label: "准备投递笔记",
    description:
      "把面试准备、面试复盘、和 HR 的沟通或公司信息存进一条投递，可以关联到某一轮面试；显示确认卡，用户接受前不写入。" +
      "先用 search_tracked_applications 找到投递。",
    parameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const view = await records.prepareNote(value);
      const approval = await approvals.request(createChatNoteApprovalDraft(view), { proposalId: view.id });
      return toolResult({ approvalRequestId: approval.id, instruction: "确认卡已显示，等待用户确认。不要声称已经保存。" });
    },
  };
  return { ...tool, capability: chatTrackerCapability("tracker.chat_note", "reversible") } as CapabilityAgentTool;
}
