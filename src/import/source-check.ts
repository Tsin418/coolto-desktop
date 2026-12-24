import { unsupportedNumbers } from "../experience/material-ingestion-inventory.js";
import type { ExperienceCreateInput } from "../api/types.js";

/** Numbers and dates of one experience that stand nowhere in the file it was read from. */
export interface NotInFile {
  title: string;
  values: string[];
}

/** What is saved here is what later resumes may state, so a changed figure must not slip through. */
export function notInFile(candidates: readonly ExperienceCreateInput[], fileText: string): NotInFile[] {
  return candidates.flatMap(({ title, content, startDate, endDate }) => {
    const dates = [startDate, endDate].filter((date): date is string =>
      Boolean(date) && date !== "present" && unsupportedNumbers(date!, fileText).length > 0);
    const values = [...new Set([...unsupportedNumbers(content, fileText), ...dates])];
    return values.length ? [{ title, values }] : [];
  });
}

/** Safe to call for any file: a short one that holds the contact data the profile was read from. */
export function holdsContact(fileText: string, contacts: readonly (string | undefined)[]): boolean {
  const text = compact(fileText);
  return text.length <= MAX_OWN_RESUME_CHARS &&
    contacts.some((value) => value !== undefined && compact(value).length >= 5 && text.includes(compact(value)));
}

const MAX_OWN_RESUME_CHARS = 20_000;

const compact = (value: string): string => value.normalize("NFKC").replace(/[\s()-]+/gu, "").toLowerCase();
