import type { JobSourceReport } from "../../../shared/types.js";
import { joinWords, translate } from "../i18n/locale.js";

/** What the sources that brought nothing add up to, so it takes one line until the user asks. */
export function sourceTrouble(sources: readonly JobSourceReport[]) {
  const failed = sources.filter(({ state }) => state === "failed").length;
  const skipped = sources.filter(({ state }) => state === "skipped").length;
  // Several sources often have the same reason, which is said once.
  const byReason = new Map<string, string[]>();
  for (const { state, message, name } of sources) {
    if (state !== "failed" && state !== "skipped") continue;
    byReason.set(message ?? "", [...byReason.get(message ?? "") ?? [], translate(name)]);
  }
  return {
    failed, skipped,
    /** Not one source that was asked answered. */
    allFailed: failed > 0 && failed + skipped === sources.length,
    shown: sources.filter(({ state }) => state === "done" || state === "waiting"),
    reasons: [...byReason].map(([reason, names]) => ({ reason, names: joinWords(names) })),
  };
}
