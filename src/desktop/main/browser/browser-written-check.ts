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

/** What a page leaves out or adds in front without making it another number or address. */
const FRONT = /^(?:\+86(?=1[3-9]\d{9}$)|\+(?!86)\d{1,3}(?=\d{6,}$)|(?:https?)?(?:www)?)/u;

/** Whether a box shows the whole text it was given, maybe in the page's own way of writing it. */
export function showsWhole(text: string, shown: string): boolean {
  const [given, held] = [plain(text), plain(shown)];
  // The parts of a date may come in another order.
  const parts = (value: string): string => (value.match(/\d+/gu) ?? []).map(Number).sort((a, b) => a - b).join(" ");
  if (/^\d{4}-\d{2}(?:-\d{2})?$/u.test(text)) return parts(shown) === parts(text);
  // Another country's code in front of a number that came without one makes it somebody else's.
  return held !== "" && (held === given || held === given.replace(FRONT, "") || held.replace(/^\+(?!86)\d*/u, "-").replace(FRONT, "") === given.replace(FRONT, ""));
}

/** Phone numbers and dates are regrouped by the page without becoming another answer. */
function plain(value: string): string {
  return value.slice(0, 500).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, "");
}
