/**
 * "Sent" is what the user says, never something the app does: it becomes a note, which can be taken back.
 * A refusal or an acceptance that went out is also the user's answer to the offer.
 */
import type { DesktopApi } from "@desktop/types";
import type { ReplyKind } from "../../../../reply/reply-types.js";
import { translate } from "../i18n/locale.js";
import { restoreOffer, saveOfferDecision } from "../today/today-writes.js";
import { KIND_LABELS } from "./reply-labels.js";

export const DECIDES: Partial<Record<ReplyKind, "accepted" | "declined">> = { accept: "accepted", decline: "declined" };

export async function recordReply(
  api: Pick<DesktopApi, "notes" | "applications">,
  sent: { applicationId: string; interviewId: string | null; kind: ReplyKind; body: string },
): Promise<() => Promise<void>> {
  const proposal = await api.notes.prepareCreate({ applicationId: sent.applicationId, value: {
    interviewRoundId: sent.interviewId,
    // Only this kind of note counts as having followed up.
    noteType: sent.kind === "follow_up" ? "follow_up" : "general",
    content: `${translate("已发回复")} · ${translate(KIND_LABELS[sent.kind])}\n${sent.body}`,
  } });
  const { id } = await api.notes.executeProposal(proposal.id);
  const removeNote = async () => { await api.notes.executeProposal((await api.notes.prepareDelete(id)).id); };
  const decision = DECIDES[sent.kind];
  if (!decision) return removeNote;
  let before: Awaited<ReturnType<typeof saveOfferDecision>>;
  try {
    before = await saveOfferDecision(sent.applicationId, decision, api.applications);
  } catch (cause) {
    // All or nothing, so that the button can be pressed again.
    await removeNote().catch(() => undefined);
    throw cause;
  }
  return async () => {
    await restoreOffer(sent.applicationId, before, decision, api.applications);
    await removeNote();
  };
}
