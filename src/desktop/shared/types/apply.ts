import type {
  ApplyDraft, ApplyMessage, ApplyResumeChoice, ApplySource, ApplyWay, ApplyWords, PostingDelivery,
} from "../../../apply/apply-types.js";

export type {
  ApplyDraft, ApplyMessage, ApplyResumeChoice, ApplySource, ApplyWay, ApplyWords, PostingDelivery,
} from "../../../apply/apply-types.js";

/** What the app has ready for applying to one job. */
export interface ApplyPackage {
  draft: ApplyDraft;
  /** Plain texts from what is saved, for the ways nobody has written anything for. */
  templates: Record<ApplyWay, ApplyWords>;
  /** The name the attached file should have, without its ending. */
  attachmentName: string;
  /** Facts the posting asks for in the subject or the file name that the app does not know. */
  missing: string[];
  /** The addresses that stand in the posting: a mail can go to one of them only. */
  emails: string[];
}

export interface ApplyWriteInput {
  requestId: string;
  jdId: string;
  way: ApplyWay;
  resume: ApplyResumeChoice | null;
  /** What should be different, and the text it is about. */
  wish?: string;
  current?: string;
}

export interface ApplyWriteResult {
  body: string;
  sources: ApplySource[];
  /** Figures and names that no source holds, after one correction. */
  doubts: string[];
}

export interface ApplyDesktopApi {
  get(jdId: string): Promise<ApplyPackage>;
  /** Without a message the user's text is forgotten, and the plain one shows again. */
  saveMessage(input: { jdId: string; way: ApplyWay; message: Omit<ApplyMessage, "updatedAt"> | null }): Promise<void>;
  saveChoice(input: { jdId: string; way?: ApplyWay; resume?: ApplyResumeChoice }): Promise<void>;
  /** How to apply, corrected by the user in a form with its own save button. */
  saveDelivery(input: { jdId: string; delivery: PostingDelivery }): Promise<void>;
  /** Asks the model once. Saves nothing. */
  write(input: ApplyWriteInput): Promise<ApplyWriteResult>;
  cancelWrite(requestId: string): Promise<void>;
  /** Puts a copy called `name` into the folder "Coolto" among the user's downloads. */
  exportResume(input: { jdId: string; resume: ApplyResumeChoice; name: string }): Promise<{ filename: string }>;
  showExport(jdId: string): Promise<void>;
  /** A new message in the mail program. `withBody` is false when the text is too long to hand over. */
  openMail(input: { jdId: string; to: string | null; subject: string; body: string }): Promise<{ withBody: boolean }>;
}
