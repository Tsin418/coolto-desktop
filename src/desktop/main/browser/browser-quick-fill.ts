import { isAboutSomebodyElse } from "../../../browser/known-field-blocks.js";
import { planKnownWrites, type KnownFacts } from "../../../browser/known-field-values.js";
import { columnName, isAnswerChoice, isAnswerField, isEmptyField, type KnownWrite } from "../../../browser/known-field-writes.js";
import type { BrowserPageOperator, FormElementSummary, OpenField } from "../../../browser/types.js";
import { isUserOnlyFieldText } from "../../../browser/user-only-field-policy.js";
import { showsWhole } from "./browser-written-check.js";

/** Writing goes through the operator, so every guard and the review hold as for the assistant. */
export type QuickFillOperator = Pick<BrowserPageOperator,
  "tagElements" | "fieldKind" | "fillField" | "selectOption" | "setChecked" | "checkWriteAccess" | "getFillLog"> & {
  /** Puts back what a text field held before, and takes it off the list to check. */
  takeBack(fillId: string): Promise<void>;
};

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
  const asked = new Map(fields.map((field) => [field.fillId, field]));
  const filled = new Set<string>();
  const takeBack = async (fillId: string): Promise<void> => {
    // What cannot be taken back is still on the list the user checks.
    if (await operator.takeBack(fillId).then(() => true, () => false)) filled.delete(fillId);
  };
  for (const write of planKnownWrites(fields, facts)) {
    if (!operator.checkWriteAccess().ok) break;
    if (write.how === "list") {
      // An earlier answer may have made the page fill this one itself: what it holds stays.
      const now = (await operator.tagElements().catch(() => fields)).find(({ fillId }) => fillId === write.fillId);
      if (now && !isEmptyField(now)) continue;
    }
    const shown = await carryOut(operator, write);
    if (shown === undefined) continue;
    filled.add(write.fillId);
    if (write.how === "text" && !showsWhole(write.choices[0]!, shown)) await takeBack(write.fillId);
  }
  if (operator.checkWriteAccess().ok) {
    fields = await operator.tagElements().catch(() => fields);
    // An answer can make the page ask something else in a box that is written already.
    const other = fields.filter((field) => filled.has(field.fillId) && !asksTheSame(asked.get(field.fillId), field));
    for (const { fillId } of other) await takeBack(fillId);
    if (other.length) fields = await operator.tagElements().catch(() => fields);
  }
  return { filled: filled.size, ...stillEmpty(fields) };
}

function asksTheSame(before: FormElementSummary | undefined, now: FormElementSummary): boolean {
  const [was, is] = [before ? columnName(before) : "", columnName(now)];
  // Its own answer, or a tick, can become part of the name.
  return (!was || !is || is.startsWith(was) || was.startsWith(is)) && isAboutSomebodyElse(now.section) === isAboutSomebodyElse(before?.section);
}

/** Returns what the page shows. A field that does not take its value stays for the assistant, or for the user. */
async function carryOut(operator: QuickFillOperator, { fillId, choices, how }: KnownWrite): Promise<string | undefined> {
  try {
    const kind = await operator.fieldKind?.(fillId) ?? "text";
    if (how === "tick") {
      if (kind !== "check") return undefined;
      await operator.setChecked(fillId, true);
      return choices[0]!;
    }
    if (kind === "text" && how === "text") {
      return (await operator.fillField(fillId, choices[0]!))?.shown ?? choices[0]!;
    }
    if (kind !== "list") return undefined;
    for (const [at, choice] of choices.entries()) {
      try {
        await operator.selectOption(fillId, choice);
        return choice;
      } catch (error) {
        // Only a list that lacks these words is asked for the next ones.
        if (at === choices.length - 1 || !/^option_not_found/u.test(error instanceof Error ? error.message : "")) return undefined;
      }
    }
    return undefined;
  } catch { return undefined; }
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
