/** "Sent" is what the user says, never something the app does: it becomes a note, which can be taken back. */
import type { DesktopApi } from "@desktop/types";
import type { ReplyKind } from "../../../../reply/reply-types.js";
import { translate } from "../i18n/locale.js";
import { KIND_LABELS } from "./reply-labels.js";

export async function recordReply(
  api: Pick<DesktopApi, "notes">,
  sent: { applicationId: string; interviewId: string | null; kind: ReplyKind; body: string },
): Promise<() => Promise<void>> {
  const proposal = await api.notes.prepareCreate({ applicationId: sent.applicationId, value: {
    interviewRoundId: sent.interviewId,
    // Only this kind of note counts as having followed up.
    noteType: sent.kind === "follow_up" ? "follow_up" : "general",
    content: `${translate("已发回复")} · ${translate(KIND_LABELS[sent.kind])}\n${sent.body}`,
  } });
  const { id } = await api.notes.executeProposal(proposal.id);
  return async () => { await api.notes.executeProposal((await api.notes.prepareDelete(id)).id); };
}
