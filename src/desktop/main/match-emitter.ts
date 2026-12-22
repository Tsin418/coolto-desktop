import type { WebContents } from "electron";

import type { MatchReportEntry, MatchReportStore } from "../../match/report-store.js";
import type { DesktopAgentEvent } from "../shared/types.js";
import { matchReportArtifact } from "./conversation-artifact-match-report.js";
import type { ConversationStore } from "./conversation-store.js";

/** Shows every report of the conversation that has no card yet and saves it with the chat. */
export type MatchEmitter = (conversationId: string) => Promise<void>;

export function createMatchEmitter(
  target: WebContents,
  store: MatchReportStore,
  conversations: Pick<ConversationStore, "matchReports">,
): MatchEmitter {
  const shown = new Set<string>();
  return async (conversationId) => {
    // Analyses run in parallel, so two reports may be stored before the first event arrives.
    const reports = store.listAll().filter(({ report }) => !shown.has(report.id));
    if (reports.length === 0) return;
    for (const entry of reports) {
      shown.add(entry.report.id);
      send(target, conversationId, entry);
    }
    // The answer stands on its own: a refused write only costs the card after a relaunch.
    await conversations.matchReports.add(conversationId, reports).catch(() => undefined);
  };
}

/** Call after local data changed: cards whose JD or experiences changed turn to 已失效. */
export async function refreshMatchReports(
  target: WebContents,
  conversations: Pick<ConversationStore, "matchReports">,
): Promise<void> {
  for (const { conversationId, reports } of await conversations.matchReports.expireChanged()) {
    for (const entry of reports) send(target, conversationId, entry);
  }
}

function send(target: WebContents, conversationId: string, entry: MatchReportEntry): void {
  if (target.isDestroyed()) return;
  target.send("agent:event", {
    conversationId,
    event: {
      type: "match.report.created",
      data: matchReportArtifact(entry),
    } satisfies DesktopAgentEvent,
  });
}
