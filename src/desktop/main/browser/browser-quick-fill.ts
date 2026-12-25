import { setTimeout as delay } from "node:timers/promises";

import { isAboutSomebodyElse } from "../../../browser/known-field-blocks.js";
import { planKnownWrites, type KnownFacts } from "../../../browser/known-field-values.js";
import { columnName, isAnswerChoice, isAnswerField, isEmptyField, type KnownWrite } from "../../../browser/known-field-writes.js";
import type { BrowserPageOperator, FormElementSummary, OpenField } from "../../../browser/types.js";
import { isUserOnlyFieldText } from "../../../browser/user-only-field-policy.js";
import { openFieldsOf } from "./browser-open-fields.js";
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

/** Fills what the user's own material says beyond doubt; no model is asked. `ready`: waits until the page may be written to, or says that this is over. */
export async function quickFill(
  operator: QuickFillOperator, facts: KnownFacts, ready = async (): Promise<boolean> => operator.checkWriteAccess().ok,
): Promise<QuickFillResult> {
  let fields = await operator.tagElements().catch(() => []);
  if (!fields.length) fields = await fieldsNow(operator, fields);
  if (!fields.length) throw new Error("no_fields");
  const filled = new Map<string, string>();
  const takeBack = async (fillIds: string[]): Promise<void> => {
    for (const fillId of fillIds) {
      // What cannot be taken back is still on the list the user checks.
      if (await operator.takeBack(fillId).then(() => true, () => false)) filled.delete(fillId);
    }
  };
  // A page that was loaded anew has lost what was written: once more from the start.
  for (let round = 0; round < 2; round += 1) {
    const asked = new Map(fields.map((field) => [field.fillId, field]));
    const texts = new Set<string>();
    for (const write of planKnownWrites(fields, facts)) {
      if (!await ready()) break;
      if (write.how === "list") {
        // An earlier answer may have made the page fill this one itself: what it holds stays.
        const now = (await operator.tagElements().catch(() => fields)).find(({ fillId }) => fillId === write.fillId);
        if (now && !isEmptyField(now)) continue;
      }
      let shown = await carryOut(operator, write);
      // The user looked at another tab in between.
      if (shown === undefined && !operator.checkWriteAccess().ok && await ready()) shown = await carryOut(operator, write);
      if (shown === undefined) continue;
      filled.set(write.fillId, shown);
      if (write.how !== "text") continue;
      if (showsWhole(write.choices[0]!, shown)) texts.add(write.fillId);
      else await takeBack([write.fillId]);
    }
    if (!await ready()) break;
    fields = await fieldsNow(operator, fields);
    // An answer can make the page ask something else in a box that is written already.
    const other = fields.filter(({ fillId }) => texts.has(fillId)).filter((field) => !asksTheSame(asked.get(field.fillId), field));
    const lost = [...filled].filter(([fillId, shown]) => !fields.some((field) => field.fillId === fillId || field.currentValue === shown));
    await takeBack([...other, ...lost.map(([fillId]) => ({ fillId }))].map(({ fillId }) => fillId));
    if (other.length) fields = await operator.tagElements().catch(() => fields);
    if (!lost.length && fields.some(({ fillId }) => asked.has(fillId))) break;
  }
  return { filled: filled.size, ...stillEmpty(fields) };
}

/** A page that is loading has no fields for a moment. */
async function fieldsNow(operator: QuickFillOperator, before: readonly FormElementSummary[]): Promise<FormElementSummary[]> {
  for (let tries = 0; tries < 8; tries += 1) {
    const fields = await operator.tagElements().catch(() => []);
    if (fields.some(isAnswerField)) return fields;
    await delay(500);
  }
  return [...before];
}

function asksTheSame(before: FormElementSummary | undefined, now: FormElementSummary): boolean {
  const [was, is] = [before ? columnName(before) : "", columnName(now)];
  // Its own answer, or a tick, can become part of the name.
  const more = is.startsWith(was) ? is.slice(was.length).replace(now.currentValue ?? "", "") : is && "other";
  return !/\p{L}/u.test(more) && isAboutSomebodyElse(now.section) === isAboutSomebodyElse(before?.section);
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
  const open = fields.filter((field) => isAnswerField(field) && isEmptyField(field) || field.inputType === "file" && !field.currentValue);
  const choices = fields.filter(isAnswerChoice);
  const asked = choices.filter((field) => !choices.some((other) => other.checked && other.text === field.text));
  return {
    empty: openFieldsOf(fields, true).filter(({ personal }) => !personal),
    forAssistant: [...open, ...asked].some((field) => !isUserOnlyFieldText(`${columnName(field)} ${field.text ?? ""}`)),
  };
}
