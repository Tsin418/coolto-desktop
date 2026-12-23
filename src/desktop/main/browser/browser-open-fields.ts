import type { WebContents } from "electron";

import type { OpenField, PageObservationNotes } from "../../../browser/types.js";
import { isPersonalSummary, type RawFieldSummary } from "./browser-element-summary.js";

const MAX_OPEN = 40;

/** Required questions without an answer. A group of choices counts as one question. */
export function openFieldsOf(fields: readonly RawFieldSummary[]): OpenField[] {
  const open = new Map<string, OpenField & { choice: boolean }>();
  const answered = new Set<string>();
  for (const field of fields) {
    const isChoice = field.checked !== undefined;
    const question = isChoice ? field.text || field.label : field.label || field.placeholder;
    if (!question) continue;
    const name = clean(field.section && !question.includes(field.section)
      ? `${field.section} / ${question}` : question);
    const has = isChoice ? field.checked : !!field.currentValue?.trim();
    // One checked choice answers its group. A filled field says nothing about another of the same name.
    if (has) { if (isChoice) answered.add(name); }
    else if (field.required) {
      open.set(name, { label: name, personal: isPersonalSummary(field), choice: isChoice });
    }
  }
  return [...open.values()].filter((field) => !field.choice || !answered.has(field.label))
    .map(({ label, personal }) => ({ label, personal })).slice(0, MAX_OPEN);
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
