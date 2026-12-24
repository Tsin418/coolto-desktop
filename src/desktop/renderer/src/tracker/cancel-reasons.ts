import type { NoteInput } from "@desktop/types";
import { localizedRecord, translateFormat } from "../i18n/locale";

/** Why an interview did not take place. It is written down as a note; there is no status for it. */
export type CancelReason = "employer_absent" | "self_absent" | "employer_canceled" | "self_canceled";
export const CANCEL_REASONS = localizedRecord<CancelReason>({
  employer_absent: "对方没来", self_absent: "我没去", employer_canceled: "对方取消了", self_canceled: "我取消了",
});

export function cancelNote(interviewId: string, reason: CancelReason): NoteInput {
  return {
    interviewRoundId: interviewId, noteType: "interview",
    content: translateFormat("没面成：{reason}", { reason: CANCEL_REASONS[reason] }),
  };
}
