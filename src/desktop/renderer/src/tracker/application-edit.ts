import type { ApplicationRecord, ApplicationUpdateInput } from "../../../shared/types.js";
import {
  applicationFormOf,
  toUpdateInput,
  type ApplicationFormModel,
} from "./application-form.js";

type UpdateField = keyof ApplicationUpdateInput;

/**
 * An update replaces every field, but the user only typed in some. Fields left as they
 * were in `base` (the record the form showed) keep the value of `live`, which mail
 * processing may have changed since. Undefined when both changed the same field.
 */
export function mergeApplicationUpdate(
  base: ApplicationRecord,
  changes: ApplicationUpdateInput,
  live: ApplicationRecord,
): ApplicationUpdateInput | undefined {
  const shown = toUpdateInput(applicationFormOf(base));
  const merged = { ...changes } as Record<UpdateField, unknown>;
  for (const field of Object.keys(shown) as UpdateField[]) {
    if (changes[field] === shown[field]) merged[field] = live[field];
    else if (live[field] !== base[field] && live[field] !== changes[field]) return undefined;
  }
  return merged as ApplicationUpdateInput;
}

/** Moves unsaved edits made on `previous` onto `next`, a newer version of the same record. */
export function rebaseApplicationForm(
  form: ApplicationFormModel,
  previous: ApplicationRecord,
  next: ApplicationRecord,
): ApplicationFormModel {
  const shown = applicationFormOf(previous);
  const rebased = applicationFormOf(next) as Record<keyof ApplicationFormModel, string>;
  for (const field of Object.keys(shown) as Array<keyof ApplicationFormModel>) {
    if (form[field] !== shown[field]) rebased[field] = form[field];
  }
  return rebased as ApplicationFormModel;
}

export function hasApplicationEdits(
  form: ApplicationFormModel,
  application: ApplicationRecord,
): boolean {
  const edited = toUpdateInput(form);
  const shown = toUpdateInput(applicationFormOf(application));
  return (Object.keys(shown) as UpdateField[]).some((field) => edited[field] !== shown[field]);
}
