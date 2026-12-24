import type { NoteType } from "../tracker/child-types.js";

/** A reminder or a note the user asks for in a chat, as the Agent words it. */
export interface ChatReminderInput {
  applicationRef: string;
  title: string;
  /** `YYYY-MM-DD`, or with a clock time, on the user's clock. */
  remindAt: string;
  timeQuote?: string;
  interviewRef?: string;
}

export interface ChatNoteInput {
  applicationRef: string;
  noteType: NoteType;
  content?: string;
  useLastReply?: boolean;
  interviewRef?: string;
}

interface ChatRecordView {
  id: string;
  applicationId: string;
  companyName: string;
  roleName: string;
  roundNumber: number | null;
}
export interface ChatReminderView extends ChatRecordView {
  title: string;
  remindAt: string;
  /** The day and clock with the time zone, as the card shows it. */
  remindText: string;
}
export interface ChatNoteView extends ChatRecordView { noteType: NoteType; content: string }
