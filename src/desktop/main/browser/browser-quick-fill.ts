import {
  columnName, isAnswerChoice, isAnswerField, isEmptyField, planKnownWrites, type KnownFacts, type KnownWrite,
} from "../../../browser/known-field-values.js";
import type { BrowserPageOperator, FormElementSummary, OpenField } from "../../../browser/types.js";
import { isUserOnlyFieldText } from "../../../browser/user-only-field-policy.js";

/** Writing goes through the operator, so every guard and the review hold as for the assistant. */
export type QuickFillOperator = Pick<BrowserPageOperator,
  "tagElements" | "fieldKind" | "fillField" | "selectOption" | "setChecked" | "checkWriteAccess" | "getFillLog">;

export interface QuickFillResult {
  filled: number;
  /** Named fields that are still empty, without those only the user may answer. */
  empty: OpenField[];
  /** Something is left that the assistant could fill. */
  forAssistant: boolean;
}

/** Fills what the user's own material says beyond doubt; no model is asked. */
export async function quickFill(operator: QuickFillOperator, facts: KnownFacts): Promise<QuickFillResult> {
  let fields = await operator.tagElements();
  let filled = 0;
  for (const write of planKnownWrites(fields, facts)) {
    if (!operator.checkWriteAccess().ok) break;
    if (write.how === "list") {
      // An earlier answer may have made the page fill this one itself: what it holds stays.
      const now = (await operator.tagElements().catch(() => fields)).find(({ fillId }) => fillId === write.fillId);
      if (now && !isEmptyField(now)) continue;
    }
    if (await carryOut(operator, write)) filled += 1;
  }
  if (operator.checkWriteAccess().ok) fields = await operator.tagElements().catch(() => fields);
  return { filled, ...stillEmpty(fields) };
}

/** A field that does not take its value stays for the assistant, or for the user. */
async function carryOut(operator: QuickFillOperator, { fillId, choices, how }: KnownWrite): Promise<boolean> {
  try {
    const kind = await operator.fieldKind?.(fillId) ?? "text";
    if (how === "tick") {
      if (kind !== "check") return false;
      await operator.setChecked(fillId, true);
      return true;
    }
    if (kind === "text" && how === "text") {
      await operator.fillField(fillId, choices[0]!);
      return true;
    }
    if (kind !== "list") return false;
    for (const [at, choice] of choices.entries()) {
      try {
        await operator.selectOption(fillId, choice);
        return true;
      } catch (error) {
        // Only a list that lacks these words is asked for the next ones.
        if (at === choices.length - 1 || !/^option_not_found/u.test(error instanceof Error ? error.message : "")) return false;
      }
    }
    return false;
  } catch { return false; }
}

function stillEmpty(fields: readonly FormElementSummary[]): Omit<QuickFillResult, "filled"> {
  const open = fields.filter((field) => isAnswerField(field) && isEmptyField(field) ||
    field.inputType === "file" && !field.currentValue);
  const choices = fields.filter(isAnswerChoice);
  const asked = choices.filter((field) => !choices.some((other) => other.checked && other.text === field.text));
  const mine = [...open, ...asked].filter((field) => !isUserOnlyFieldText(`${columnName(field)} ${field.text ?? ""}`));
  const empty = new Map<string, OpenField>();
  for (const field of open) {
    const label = columnName(field).slice(0, 80);
    if (label && !isUserOnlyFieldText(label)) empty.set(label, { label, personal: false, fillId: field.fillId });
  }
  return { empty: [...empty.values()].slice(0, 40), forAssistant: mine.length > 0 };
}
