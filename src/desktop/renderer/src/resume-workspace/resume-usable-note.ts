import type { ResumeDraftDetail } from "../../../shared/types.js";
import { isEnlargedResumeLayout } from "../../../../resume/layout-text-size.js";
import { canPolishLayout, usableHints } from "../../../../resume/workspace/usable-hint.js";
import { appLocale, translateFormat } from "../i18n/locale.js";

type Draft = Pick<ResumeDraftDetail, "structure" | "compileResult" | "pendingChange" | "deliveryManifest">;

function shortfallsOf(draft: Draft) {
  return draft.pendingChange ? undefined : draft.deliveryManifest?.shortfalls;
}

/** One line about what a usable resume still lacks; empty for one that lacks nothing. */
export function resumeUsableNote(draft: Draft): string {
  // An enlarged page is not empty any more; the offer beside it says how short the content is.
  const enlarged = isEnlargedResumeLayout(draft.structure);
  const shortfalls = (shortfallsOf(draft) ?? []).filter((code) => !enlarged || code !== "page_underfilled");
  const zh = appLocale.value === "zh-CN";
  const lines = usableHints(shortfalls, draft.compileResult)
    .map(({ text, values }) => translateFormat(text, values));
  return lines.length ? lines.join(zh ? "，" : "; ") + (zh ? "。" : ".") : "";
}

/** Offered only where another round with the assistant can change something. */
export function offersLayoutPolish(draft: Draft): boolean {
  return canPolishLayout(shortfallsOf(draft));
}
