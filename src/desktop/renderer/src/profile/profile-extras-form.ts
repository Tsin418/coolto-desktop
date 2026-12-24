import {
  normalizeProfileExtras, PROFILE_REFUSED, refusedProfileWords,
  type ProfileExtras, type ProfileExtrasChange,
} from "../../../../profile/profile-extras.js";

/** The same fields as typed: lists are one line each, choices are their stored code. */
export interface ProfileExtrasDraft {
  jobTypes: string[];
  workMode: string;
  expectedSalary: string;
  availability: string;
  certificates: string;
  languages: string;
  resumeBulletStyle: string;
  resumeAvoidTerms: string;
}

const TEXTS = ["expectedSalary", "availability"] as const;
const LISTS = ["certificates", "languages", "resumeAvoidTerms"] as const;
const CHOICES = ["workMode", "resumeBulletStyle"] as const;

export function extrasDraft(profile: ProfileExtras): ProfileExtrasDraft {
  return {
    jobTypes: [...profile.jobTypes ?? []], workMode: profile.workMode ?? "",
    expectedSalary: profile.expectedSalary ?? "", availability: profile.availability ?? "",
    certificates: profile.certificates?.join("，") ?? "", languages: profile.languages?.join("，") ?? "",
    resumeBulletStyle: profile.resumeBulletStyle ?? "", resumeAvoidTerms: profile.resumeAvoidTerms?.join("，") ?? "",
  };
}

/** The items of a line, however they are separated, each once. */
export function splitItems(line: string): string[] {
  return [...new Set(line.split(/[,，、;；\n]/u).map((item) => item.normalize("NFKC").trim()).filter(Boolean))];
}

export function extrasErrors(draft: ProfileExtrasDraft): Partial<Record<keyof ProfileExtrasDraft, string>> {
  const errors: Partial<Record<keyof ProfileExtrasDraft, string>> = {};
  for (const key of [...TEXTS, "certificates", "languages"] as const) {
    if (refusedProfileWords(draft[key], key === "expectedSalary") !== undefined) errors[key] = PROFILE_REFUSED;
  }
  for (const key of LISTS) {
    const items = splitItems(draft[key]);
    if (items.length > 20) errors[key] = "最多填写 20 项";
    else if (items.some((item) => [...item].length > 120)) errors[key] = "每一项最多 120 个字";
    else if (!errors[key]) {
      try { normalizeProfileExtras({ [key]: items }); } catch (reason) { errors[key] = (reason as Error).message; }
    }
  }
  return errors;
}

export function extrasChanges(before: ProfileExtrasDraft, after: ProfileExtrasDraft): ProfileExtrasChange {
  const [current, next] = [stored(before), stored(after)];
  return Object.fromEntries(Object.entries(next).filter(([key, value]) =>
    JSON.stringify(value) !== JSON.stringify(current[key]))) as ProfileExtrasChange;
}

function stored(draft: ProfileExtrasDraft): Record<string, unknown> {
  return {
    jobTypes: [...draft.jobTypes].sort(),
    ...Object.fromEntries(CHOICES.map((key) => [key, draft[key] || null])),
    ...Object.fromEntries(TEXTS.map((key) => [key, draft[key].normalize("NFKC").trim() || null])),
    ...Object.fromEntries(LISTS.map((key) => [key, splitItems(draft[key])])),
  };
}
