import { canonicalHash } from "../../agent-task/canonical-hash.js";
import type { JsonValue } from "../../agent-task/json-types.js";
import { resolvePreferences } from "../../preference/resolution.js";
import type { PreferenceReaderV1, PreferenceResolutionV1 } from "../../preference/types.js";
import { careerTargetFingerprint } from "../../profile/career-targets.js";
import type { UserProfile } from "../../api/types.js";
import type {
  ResumeProfilePreferenceContext,
} from "../../resume/workspace/profile-preference-binding.js";

type ProfileFields = Pick<UserProfile, "careerTargets" | "entityVersion">
  & Partial<Pick<UserProfile, "preferredLanguage" | "resumeStyle">>;

/** What the user set in the profile for every new resume. */
export interface ResumeDefaults {
  language: string | null;
  style: string | null;
}

interface ResumeProfileReader {
  getUserProfile(): Promise<ProfileFields>;
  getProfileContext?: () => Promise<{
    profile: ProfileFields;
    localVersion: number;
  }>;
}

/** The hash of the resolution itself differs from one conversation to the next. */
export function preferenceDecisionHash(
  { applied, overridden, conflicts }: Pick<PreferenceResolutionV1, "applied" | "overridden" | "conflicts">,
): string {
  return canonicalHash({
    applied: applied.map(({ preferenceId, key, valueHash, reason }) => ({ preferenceId, key, valueHash, reason })),
    overridden, conflicts,
  } as unknown as JsonValue);
}

export async function resolveResumeProfilePreferenceContext(
  ownerId: string,
  sessionId: string,
  profiles: ResumeProfileReader,
  preferences: PreferenceReaderV1,
): Promise<ResumeProfilePreferenceContext & { resumeDefaults: ResumeDefaults }> {
  const profileContext = profiles.getProfileContext
    ? await profiles.getProfileContext()
    : undefined;
  const profile = profileContext?.profile ?? await profiles.getUserProfile();
  const primary = profile.careerTargets?.find((target) => target.isPrimary);
  const targetFingerprint = primary ? careerTargetFingerprint(primary) : null;
  const resolution = resolvePreferences({
    preferences: await preferences.listPreferences(),
    context: {
      ownerId, sessionId, turnId: "resume-context", actionId: "resume-context",
      taskScope: "resume", targetFingerprint, domain: null,
    },
    now: new Date().toISOString(),
  });
  return {
    profileEntityVersion: profile.entityVersion ?? 0,
    ...(profileContext ? { profileLocalVersion: profileContext.localVersion } : {}),
    preferenceResolutionHash: resolution.resolutionHash,
    preferenceDecisionHash: preferenceDecisionHash(resolution),
    targetFingerprint,
    resumeDefaults: {
      language: profile.preferredLanguage ?? null, style: profile.resumeStyle ?? null,
    },
    explainability: {
      appliedKeys: resolution.applied.map((item) => item.key),
      overriddenCount: resolution.overridden.length,
      conflictCount: resolution.conflicts.length,
    },
    resolution,
  };
}
