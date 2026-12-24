import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { presentAssistantText } from "../../../agent/user-visible-text.js";
import type { JdReader, JdWriter } from "../../../api/types.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import type { InterviewProposalService } from "../tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../tracker/interview-sync-store.js";
import type { NoteProposalService } from "../tracker/note-proposal-service.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";
import { MailTrackerUpdateService } from "./mail-tracker-update-service.js";
import { noticeApplicationWriter } from "./notice-application-writer.js";
import { TrackerChatRecords } from "./tracker-chat-records.js";
import { userMessageTexts } from "./user-message-texts.js";

/** An answer worth keeping; "好的，我来保存" in front of it is not. */
const SHORTEST_REPLY = 80;

export interface ConversationTracker {
  updates: MailTrackerUpdateService;
  records: TrackerChatRecords | undefined;
}

/** What one conversation reads from the tracker and prepares for it. Both parts share their references. */
export function conversationTracker(deps: {
  applications: ApplicationSyncStore;
  interviews: InterviewSyncStore;
  interviewProposals: InterviewProposalService;
  reminderProposals: ReminderProposalService;
  noteProposals?: NoteProposalService | undefined;
  jds: JdReader & JdWriter;
}, messages: () => readonly AgentMessage[]): ConversationTracker {
  const { applications, interviews, interviewProposals, reminderProposals, noteProposals } = deps;
  const common = {
    applications, interviews, reminderProposals, userTexts: () => userMessageTexts(messages()),
    deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const updates = new MailTrackerUpdateService({
    ...common, interviewProposals, newApplications: noticeApplicationWriter({ jobs: deps.jds, applications }),
  });
  return {
    updates,
    records: noteProposals && new TrackerChatRecords({
      ...common, noteProposals, references: updates.references, lastReply: () => lastReply(messages()),
    }),
  };
}

/** The newest real answer, in the words the user saw. */
export function lastReply(messages: readonly AgentMessage[]): string | undefined {
  return messages.flatMap((message) => {
    if (message.role !== "assistant" || !Array.isArray(message.content)) return [];
    const text = message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim();
    return text.length >= SHORTEST_REPLY ? [presentAssistantText(text)] : [];
  }).at(-1);
}
