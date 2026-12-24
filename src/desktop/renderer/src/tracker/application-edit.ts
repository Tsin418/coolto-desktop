import type { ApplicationRecord, ApplicationUpdateInput } from "../../../shared/types.js";
import {
  applicationFormOf,
  toUpdateInput,
  type ApplicationFormModel,
} from "./application-form.js";

type UpdateField = keyof ApplicationUpdateInput;
/** The one resume that was sent sits in one of two fields: they always move together. */
const RESUME_FIELDS = ["resumeId", "resumeFileId"] as const;
type ResumeLink = Pick<ApplicationUpdateInput, (typeof RESUME_FIELDS)[number]>;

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
    const [now, before] = [live[field] ?? null, base[field] ?? null];
    if (changes[field] === shown[field]) merged[field] = now;
    else if (now !== before && now !== changes[field]) return undefined;
  }
  if (!sameResume(changes, shown)) {
    if (!sameResume(live, base) && !sameResume(live, changes)) return undefined;
    for (const field of RESUME_FIELDS) merged[field] = changes[field];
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
  if (!sameResume(form, shown)) {
    for (const field of RESUME_FIELDS) rebased[field] = form[field];
  }
  return rebased as ApplicationFormModel;
}

function sameResume(left: ResumeLink, right: ResumeLink): boolean {
  return RESUME_FIELDS.every((field) => (left[field] || null) === (right[field] || null));
}

export function hasApplicationEdits(
  form: ApplicationFormModel,
  application: ApplicationRecord,
): boolean {
  const edited = toUpdateInput(form);
  const shown = toUpdateInput(applicationFormOf(application));
  return (Object.keys(shown) as UpdateField[]).some((field) => edited[field] !== shown[field]);
}
