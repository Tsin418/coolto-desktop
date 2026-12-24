import type { BrowserFieldWriteRecord, OpenField } from "../../../browser/types.js";
import type { RawFieldSummary } from "./browser-element-summary.js";

const TYPED = ["input", "textarea", "contenteditable"];

/**
 * Answers the page changed after they were written: its reader of the uploaded resume often comes
 * late and puts its own guess there. The user must check what the page holds, not what was written.
 */
export function changedAnswers(
  written: readonly BrowserFieldWriteRecord[], fields: readonly RawFieldSummary[],
): Array<OpenField & { fillId: string; shown: string }> {
  const now = new Map(fields.filter(({ checked }) => checked === undefined).map((field) => [field.fillId, field]));
  return written.flatMap(({ fillId, label, valueAfter, elementType }) => {
    const field = now.get(fillId);
    if (!field || !plain(valueAfter)) return [];
    const shown = (field.currentValue ?? "").trim();
    // A list may show its answer in another way later on; a text that was typed stays what it was.
    const same = TYPED.includes(elementType) ? plain(shown) === plain(valueAfter)
      : plain(shown) !== "" && (plain(shown).includes(plain(valueAfter)) || plain(valueAfter).includes(plain(shown)));
    return same ? [] : [{ fillId, label, shown, personal: false, reason: "changed" as const }];
  });
}

/** Phone numbers and dates are regrouped by the page without becoming another answer. */
function plain(value: string): string {
  return value.slice(0, 500).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, "");
}
