import type { UserProfile } from "../api/types.js";
import type { ProfileJobType, ProfileWorkMode } from "./profile-extras.js";

export interface JobSearchDefaults {
  /** Roles to search for, the primary target first. */
  keywords: string[];
  /** In the order the user likes them. */
  cities: string[];
  jobTypes: ProfileJobType[];
  workMode: ProfileWorkMode | null;
  /** The user only wants remote jobs. */
  remote: boolean;
}

type SearchedProfile = Pick<UserProfile, "careerTargets" | "currentTitle" | "jobTypes" | "workMode">
  & Partial<Pick<UserProfile, "targetRoles" | "targetLocations">>;

/** The start values of a job search from what the user filled in once. Guesses nothing else. */
export function jobSearchDefaults(profile: SearchedProfile): JobSearchDefaults {
  const targets = [...profile.careerTargets ?? []].sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary));
  const roles = unique(targets.map(({ role }) => role));
  const cities = unique(targets.flatMap(({ locations }) => locations));
  return {
    keywords: roles.length ? roles : unique(profile.targetRoles?.length ? profile.targetRoles : [profile.currentTitle]),
    cities: cities.length ? cities : unique(profile.targetLocations ?? []),
    jobTypes: [...profile.jobTypes ?? []],
    workMode: profile.workMode ?? null,
    remote: profile.workMode === "remote",
  };
}

function unique(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.map((value) => value?.trim() ?? "").filter(Boolean))];
}
