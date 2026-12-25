import { knownKeyOf, plainColumnName, type KnownKey } from "./known-field-names.js";
import type { FormElementSummary } from "./types.js";

/** A field of the page whose name says what it asks for. */
export interface Column { field: FormElementSummary; key: KnownKey; section: string; name: string }

/** One thing to write. `choices`: tried in order, each has to be offered word for word. */
export interface KnownWrite { fillId: string; choices: string[]; how: "text" | "list" | "tick" }

const NOTHING_CHOSEN = /^(?:请选择.*|(?:please )?(?:select|choose)\b.*|[-–—\s]*|--.*--)$/iu;
export const DIAL_ONLY = /^(?:(?:china|中国(?:大陆)?)\s*)?[(（]?\+\d{1,4}[)）]?$/iu;
const PLAIN_TYPES = ["submit", "button", "reset", "image", "password", "hidden", "file", "checkbox", "radio"];

export function isAnswerChoice(field: FormElementSummary): boolean { return field.checked !== undefined; }

/** A field that is answered by a text or an entry of a list. */
export function isAnswerField(field: FormElementSummary): boolean {
  if (isAnswerChoice(field) || PLAIN_TYPES.includes(field.inputType ?? "")) return false;
  if (["input", "textarea", "select", "contenteditable"].includes(field.elementType) || field.role === "combobox") return true;
  // A list the page draws itself: its box shows that nothing is chosen.
  return ["button", "other"].includes(field.elementType) &&
    (NOTHING_CHOSEN.test(field.text?.trim() || "x") || knownKeyOf(field.label) === "dialCode" ||
      DIAL_ONLY.test(field.currentValue?.trim() || field.text?.trim() || ""));
}

export function isEmptyField(field: FormElementSummary): boolean {
  const held = field.currentValue?.trim() ?? "";
  return !held || held === field.placeholder.trim() || NOTHING_CHOSEN.test(held);
}

export function columnName(field: FormElementSummary): string {
  return plainColumnName(field.label || field.placeholder);
}

export function writeOf(field: FormElementSummary, value: string, choices: string[]): KnownWrite | undefined {
  const { fillId, inputType, options } = field;
  if (value === "present") return undefined;
  if (inputType === "date" && !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return undefined;
  if (inputType === "month") return /^\d{4}-\d{2}/u.test(value) ? { fillId, choices: [value.slice(0, 7)], how: "text" } : undefined;
  if (field.elementType === "select" && options?.length) {
    const offered = choices.map((choice) => options.find((option) => sameText(option, choice) ||
      sameText(option.replace(/\s*[(（]?\+\d{1,4}[)）]?$/u, ""), choice))).find(Boolean);
    return offered ? { fillId, choices: [offered], how: "list" } : undefined;
  }
  const list = field.elementType === "select" || field.role === "combobox" || field.readOnly === true ||
    ["button", "other"].includes(field.elementType);
  return { fillId, choices: list ? choices : [value], how: list ? "list" : "text" };
}

const sameText = (a: string, b: string): boolean => plainText(a) === plainText(b);
export const plainText = (text: string): string => text.normalize("NFKC").replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").trim().toLowerCase();
