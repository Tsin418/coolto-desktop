import type { ActionExecutorRegistry } from "../approvals/executor-registry.js";
import type { ApprovalDraft } from "../approvals/types.js";
import type { TrackerChatRecords } from "../desktop/main/mail-connections/tracker-chat-records.js";
import type { ChatNoteView, ChatReminderView } from "./tracker-chat-types.js";

export const TRACKER_CHAT_RECORD_ACTION = "tracker.chat_record";
const PREVIEW_LENGTH = 1_200;

const NOTE_TYPES: Record<ChatNoteView["noteType"], string> = {
  general: "普通记录", interview: "面试记录", follow_up: "跟进记录", company: "公司信息",
};

export function createChatReminderApprovalDraft(view: ChatReminderView): ApprovalDraft {
  return {
    actionType: TRACKER_CHAT_RECORD_ACTION,
    scopeKey: `tracker-chat-reminder:${view.applicationId}:${view.remindAt}`,
    risk: "write",
    title: "添加一条提醒",
    description: "确认后存进这条投递，到时间由这台电脑发出通知。",
    preview: { summary: [
      ...about(view),
      { label: "提醒", value: view.title },
      { label: "提醒时间", value: view.remindText },
    ] },
  };
}

export function createChatNoteApprovalDraft(view: ChatNoteView): ApprovalDraft {
  const characters = [...view.content];
  return {
    actionType: TRACKER_CHAT_RECORD_ACTION,
    scopeKey: `tracker-chat-note:${view.applicationId}:${view.id}`,
    risk: "write",
    title: "保存投递笔记",
    description: "确认后存进这条投递，以后在「投递与面试」里可以查看和修改。",
    preview: {
      summary: [
        ...about(view),
        { label: "笔记类型", value: NOTE_TYPES[view.noteType] },
        { label: "字数", value: String(characters.length) },
      ],
      items: [{
        title: "笔记内容",
        description: characters.length > PREVIEW_LENGTH ? `${characters.slice(0, PREVIEW_LENGTH).join("")}…` : view.content,
      }],
    },
  };
}

function about(view: ChatReminderView | ChatNoteView) {
  return [
    { label: "岗位", value: `${view.companyName} · ${view.roleName}` },
    ...view.roundNumber ? [{ label: "面试轮次", value: String(view.roundNumber) }] : [],
  ];
}

export function registerTrackerChatApproval(executors: ActionExecutorRegistry, records: TrackerChatRecords | undefined): void {
  if (!records) return;
  executors.register(TRACKER_CHAT_RECORD_ACTION, {
    execute: async ({ payload }) => {
      const id = (payload as { proposalId?: unknown } | null)?.proposalId;
      if (typeof id !== "string") throw new Error("确认内容已失效，请重新检查");
      const kind = await records.execute(id);
      return { summary: kind === "note" ? "笔记已保存到「投递与面试」。" : "提醒已保存到「投递与面试」。" };
    },
  });
}
