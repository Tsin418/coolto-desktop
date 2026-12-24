import { randomUUID } from "node:crypto";

import type { UserProfile } from "../../../api/types.js";
import type { PreferenceKeyV1, PreferenceV1, PreferenceValueV1 } from "../../../preference/types.js";
import { careerTargetFingerprint, type CareerTargetV1 } from "../../../profile/career-targets.js";
import { jobSearchDefaults } from "../../../profile/job-search-defaults.js";
import type { ProfileBulletStyle, ProfileWorkMode } from "../../../profile/profile-extras.js";
import type { ProfileChangeSet } from "../../../profile/types.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { ProfileProposalService } from "../profile/profile-proposal-service.js";
import { mergeProfile } from "../profile/profile-sync-mapping.js";
import type { ProfileSyncStore } from "../profile/profile-sync-store.js";
import { createPreferenceSnapshot, updatePreferenceSnapshot } from "./preference-sync-mapping.js";
import type { PreferenceSyncStore } from "./preference-sync-store.js";

const PROFILE_RULE = "profile:";
/** Places come last: they change the fingerprint by which the other rules name the direction. */
const MOVED_KEYS = [
  "resume.tone", "resume.bullet_style", "resume.avoid_terms", "job_search.work_mode", "job_search.location_priority",
] as const satisfies readonly PreferenceKeyV1[];

/** Such a rule is a field of the profile. It is changed there and cannot be saved as a rule. */
export const isProfileRule = (id: string): boolean => id.startsWith(PROFILE_RULE);

/** What the profile says about looking for jobs and writing, as the rules their readers know. */
export function profileRules(profile: UserProfile, ownerId: string): PreferenceV1[] {
  const values: Array<[PreferenceKeyV1, PreferenceValueV1 | undefined]> = [
    ["resume.bullet_style", profile.resumeBulletStyle],
    ["resume.avoid_terms", profile.resumeAvoidTerms],
    ["job_search.location_priority", jobSearchDefaults(profile).cities.slice(0, 20)],
    ["job_search.work_mode", profile.workMode],
  ];
  return values.flatMap(([key, value]) => {
    if (!value?.length) return [];
    try {
      return [createPreferenceSnapshot(ownerId, `${PROFILE_RULE}${key}`,
        { key, value, scope: { kind: "global" }, priority: 0 }, profile.updatedAt ?? new Date(0).toISOString())];
    } catch { return []; }
  });
}

/**
 * Rules used to live beside the profile, in a list of their own. The ones in use become fields
 * of the profile, where the user sees and edits them; the saved rule is switched off, not
 * deleted. Rules of a career target that is not the primary one stay as they are, and so does
 * one the profile has no room for: it goes on counting as a rule.
 */
export async function moveRulesIntoProfile(stores: {
  preferences: PreferenceSyncStore; profiles: ProfileSyncStore; profileProposals: ProfileProposalService;
}): Promise<void> {
  const saved = await stores.preferences.listStored();
  if (!saved.length) return;
  const { profile, syncStatus } = await stores.profiles.getProfileContext();
  if (syncStatus === "conflict" || syncStatus === "failed") return;
  const primary = profile.careerTargets.find(({ isPrimary }) => isPrimary);
  const fingerprint = primary && careerTargetFingerprint(primary);
  const rules = saved.filter(({ scope }) => !scope.targetFingerprint || scope.targetFingerprint === fingerprint)
    .sort((left, right) => rank(right) - rank(left) || right.priority - left.priority ||
      right.confirmedAt.localeCompare(left.confirmedAt));
  for (const key of MOVED_KEYS) {
    await moveRules(stores, rules.filter((rule) => rule.key === key)).catch(() => undefined);
  }
}

/** All rules of one key, the one that counts first. */
async function moveRules(stores: Parameters<typeof moveRulesIntoProfile>[0], rules: readonly PreferenceV1[]): Promise<void> {
  if (!rules.length) return;
  const { profile } = await stores.profiles.getProfileContext();
  const changes = changesFrom(rules.filter(({ expiresAt }) => !expiresAt || Date.parse(expiresAt) > Date.now()), profile);
  if (JSON.stringify(mergeProfile(profile, changes)) !== JSON.stringify(profile)) {
    await stores.profileProposals.execute((await stores.profileProposals.prepareUpdate(changes)).id);
  }
  // The one that counts goes last, so a weaker one can never take its place after a sudden stop.
  for (const rule of [...rules].reverse()) {
    stores.preferences.enqueueUpdate(createUuidV7(), stores.preferences.currentEntity(rule.id),
      updatePreferenceSnapshot(rule, { status: "disabled" }, new Date().toISOString()));
  }
}

/** The order in which a reader picks one of several rules: the most specific, then the newest. */
function rank({ scope }: PreferenceV1): number {
  return scope.targetFingerprint ? 2 : scope.kind === "global" ? 0 : 1;
}

function changesFrom(rules: readonly PreferenceV1[], profile: UserProfile): ProfileChangeSet {
  const value = (key: PreferenceKeyV1) => rules.find((rule) => rule.key === key)?.value;
  const [tone, bullets, avoid, places, mode] = [value("resume.tone"), value("resume.bullet_style"),
    value("resume.avoid_terms"), value("job_search.location_priority"), value("job_search.work_mode")];
  return {
    ...(tone ? { resumeStyle: String(tone) } : {}),
    ...(bullets ? { resumeBulletStyle: bullets as ProfileBulletStyle } : {}),
    ...(Array.isArray(avoid) ? { resumeAvoidTerms: union(profile.resumeAvoidTerms ?? [], avoid) } : {}),
    ...(Array.isArray(places) ? { careerTargets: withPlaces(profile.careerTargets ?? [], places) } : {}),
    ...(mode ? { workMode: mode as ProfileWorkMode } : {}),
  };
}

/** The places in their order go to the main direction, before those it already has. */
function withPlaces(targets: readonly CareerTargetV1[], places: readonly string[]): CareerTargetV1[] {
  const main = targets.find(({ isPrimary }) => isPrimary) ?? targets[0];
  if (!main) {
    return [{ id: randomUUID(), idKind: "opaque", role: null, industries: [], locations: [...places], isPrimary: true }];
  }
  const locations = union(places, main.locations);
  const same = careerTargetFingerprint({ ...main, locations });
  return targets.filter((target) => target === main || careerTargetFingerprint(target) !== same).map((target) => target !== main || JSON.stringify(locations) === JSON.stringify(main.locations) ? target
    : { ...target, locations, ...(target.idKind === "opaque" ? {} : { id: randomUUID(), idKind: "opaque" as const }) });
}

const union = (first: readonly string[], second: readonly string[]): string[] => [...new Set([...first, ...second])];
