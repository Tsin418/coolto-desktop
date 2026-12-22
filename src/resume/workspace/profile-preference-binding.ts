import type { PreferenceResolutionV1 } from "../../preference/types.js";

export interface ResumeProfilePreferenceBinding {
  profileEntityVersion: number;
  /** Local projection revision; absent on legacy persisted workspaces. */
  profileLocalVersion?: number;
  /** Holds for one conversation only: the id of the conversation is part of it. */
  preferenceResolutionHash: string;
  /** What the preferences decide, whatever the conversation; absent on older drafts. */
  preferenceDecisionHash?: string;
  targetFingerprint: string | null;
  explainability: {
    appliedKeys: string[];
    overriddenCount: number;
    conflictCount: number;
  };
}

/** A resume outlives the chat it was written in, so another conversation is no difference. */
export function sameProfilePreference(
  left: ResumeProfilePreferenceBinding | undefined,
  right: ResumeProfilePreferenceBinding | undefined,
): boolean {
  if (!left || !right) return !left && !right;
  const samePreferences = left.preferenceDecisionHash && right.preferenceDecisionHash
    ? left.preferenceDecisionHash === right.preferenceDecisionHash
    : left.preferenceResolutionHash === right.preferenceResolutionHash;
  return samePreferences &&
    left.profileEntityVersion === right.profileEntityVersion &&
    left.profileLocalVersion === right.profileLocalVersion &&
    left.targetFingerprint === right.targetFingerprint;
}

export interface ResumeProfilePreferenceContext extends ResumeProfilePreferenceBinding {
  resolution: PreferenceResolutionV1;
}
