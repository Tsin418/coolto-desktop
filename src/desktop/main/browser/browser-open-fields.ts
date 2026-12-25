import type { WebContents } from "electron";

import { isAnswerField, isEmptyField } from "../../../browser/known-field-writes.js";
import type { OpenField, PageObservationNotes } from "../../../browser/types.js";
import { isUserOnlyStatement } from "../../../browser/user-only-statement.js";
import { isPersonalSummary, type RawFieldSummary } from "./browser-element-summary.js";

const MAX_OPEN = 40;

/** Required and personal questions without an answer. A group of choices counts as one question. `every`: also the fields nobody has to fill in. */
export function openFieldsOf(fields: readonly RawFieldSummary[], every = false): OpenField[] {
  const open = new Map<string, OpenField & { choice: boolean }>();
  const answered = new Set<string>();
  const sections = new Map<string, Set<string>>();
  for (const field of fields) {
    const asked = sections.get(clean(questionOf(field))) ?? new Set<string>();
    sections.set(clean(questionOf(field)), asked.add(field.section ?? ""));
  }
  for (const field of fields) {
    const isChoice = field.checked !== undefined;
    const question = questionOf(field);
    // A link about equal opportunity, or a button such as "Clear", asks nothing.
    if (!question || !isChoice && !field.required && (field.elementType === "a" || field.elementType === "button" &&
      field.role !== "combobox" && field.label === field.text)) continue;
    // A heading is named only where it tells blocks or like questions apart: it would hide the question.
    const section = field.section ?? "";
    const name = clean(section && !question.includes(section) && (/#\d/u.test(section) || sections.get(clean(question))!.size > 1)
      ? `${section.slice(0, 30)} / ${question}` : question);
    const has = isChoice ? field.checked : !isEmptyField(field);
    // One checked choice answers its group. A filled field says nothing about another of the same name.
    if (has) { if (isChoice) answered.add(name); }
    else {
      // A declaration to tick is the user's, like a personal question.
      const personal = isPersonalSummary(field) || isChoice && isUserOnlyStatement(question);
      if (!field.required && !personal && !(every && (field.inputType === "file" || isAnswerField(field)))) continue;
      const known = open.get(name);
      if (known && !known.reason) continue;
      open.set(name, { label: name, personal, choice: isChoice, fillId: known?.fillId ?? field.fillId,
        // A personal question the page does not require is listed too: it is still the user's to decide.
        ...(field.required ? {} : { reason: personal ? "yours" as const : "empty" as const }) });
    }
  }
  return [...open.values()].filter((field) => !field.choice || !answered.has(field.label))
    .map(({ choice: _choice, ...field }) => field).slice(0, MAX_OPEN);
}

function questionOf(field: RawFieldSummary): string {
  return (field.checked !== undefined ? field.text || field.label : field.label || field.placeholder) ?? "";
}

function clean(label: string): string {
  return label.replace(/\s*[*＊✱]\s*/gu, " ").replace(/\s+/gu, " ").trim().slice(0, 80);
}

/** Forms of another site inside this page. The browser keeps them apart, and so does the host. */
export function observationNotes(contents: WebContents): PageObservationNotes {
  const main = contents.mainFrame;
  if (!main || main.isDestroyed()) return { foreignFrames: [] };
  const foreignFrames = main.framesInSubtree
    .filter((frame) => frame !== main && !frame.isDestroyed() && frame.origin !== main.origin &&
      /^https?:\/\//u.test(frame.url))
    .map((frame) => frame.url.slice(0, 1000));
  return { foreignFrames: [...new Set(foreignFrames)].slice(0, 5) };
}
