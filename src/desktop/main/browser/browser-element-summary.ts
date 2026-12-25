import type { FormElementSummary } from "../../../browser/types.js";
import { isUserOnlyFieldText } from "../../../browser/user-only-field-policy.js";

/** As the page script returns it; the technical name helps to judge a field and goes no further. */
export type RawFieldSummary = FormElementSummary & { fieldName?: string };

/** Exported for tests: the only shape of a page element that reaches the model. */
export function normalizeSummary(raw: RawFieldSummary): FormElementSummary {
  // What the user answered in a field only they may answer stays on the page.
  const personal = isPersonalSummary(raw);
  const isPrompt = /^(?:请选择|(?:please )?(?:select|choose)\b)/iu.test(raw.text ?? "");
  const isAnswer = ["checkbox", "radio"].includes(raw.inputType ?? raw.role ?? "");
  return {
    fillId: String(raw.fillId ?? ""),
    elementType: normalizeElementType(raw.elementType),
    ...(raw.inputType ? { inputType: String(raw.inputType) } : {}),
    ...(raw.role ? { role: String(raw.role).slice(0, 80) } : {}),
    ...(raw.text && (!personal || isAnswer || isPrompt) ? { text: String(raw.text).slice(0, 300) } : {}),
    label: String(raw.label ?? "").slice(0, 200),
    placeholder: String(raw.placeholder ?? "").slice(0, 200),
    required: Boolean(raw.required),
    ...(raw.currentValue !== undefined && !personal
      ? { currentValue: String(raw.currentValue).slice(0, 500) }
      : {}),
    ...(raw.checked !== undefined && !personal ? { checked: Boolean(raw.checked) } : {}),
    ...(raw.readOnly ? { readOnly: true } : {}),
    ...(raw.options?.length ? { options: raw.options.slice(0, 40).map((item) => String(item).slice(0, 80)) } : {}),
    ...(raw.optionCount ? { optionCount: Number(raw.optionCount) } : {}),
    ...(raw.section ? { section: String(raw.section).slice(0, 80) } : {}),
    ...(raw.hint ? { hint: String(raw.hint).slice(0, 160) } : {}),
    ...(raw.problem && !personal ? { problem: String(raw.problem).slice(0, 160) } : {}),
  };
}

export function isPersonalSummary(raw: RawFieldSummary): boolean {
  return [raw.label, raw.placeholder, raw.fieldName, raw.checked === undefined ? "" : raw.text]
    .some((name) => !!name && isUserOnlyFieldText(String(name)));
}

function normalizeElementType(
  value: FormElementSummary["elementType"] | string | undefined,
): FormElementSummary["elementType"] {
  switch (value) {
    case "input":
    case "textarea":
    case "select":
    case "button":
    case "a":
    case "contenteditable":
      return value;
    default:
      return "other";
  }
}
