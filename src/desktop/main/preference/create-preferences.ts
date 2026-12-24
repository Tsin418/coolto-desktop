import type { PreferenceSuggestionStore } from "../agent-task/preference-suggestion-store.js";
import type { ProfileProposalService } from "../profile/profile-proposal-service.js";
import type { ProfileSyncStore } from "../profile/profile-sync-store.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { PreferenceProposalService } from "./preference-proposal-service.js";
import { PreferenceSyncStore } from "./preference-sync-store.js";
import { moveRulesIntoProfile, profileRules } from "./profile-rules.js";

/** The habits a user confirmed are fields of the profile; readers of rules still get them as rules. */
export async function createPreferences(input: {
  ownerId: string;
  syncStore: LocalSyncStore;
  changed: () => void;
  profiles: ProfileSyncStore;
  profileProposals: ProfileProposalService;
  suggestions?: PreferenceSuggestionStore;
}): Promise<{ preferences: PreferenceSyncStore; preferenceProposals: PreferenceProposalService }> {
  const { ownerId, profiles, profileProposals } = input;
  const preferences = new PreferenceSyncStore(ownerId, input.syncStore, input.changed,
    async () => profileRules((await profiles.getProfileContext()).profile, ownerId));
  // One that cannot be moved now still counts as a rule, and is tried again at the next start.
  const move = () => moveRulesIntoProfile({ preferences, profiles, profileProposals }).catch(() => undefined);
  await move();
  return {
    preferences,
    preferenceProposals: new PreferenceProposalService(ownerId, preferences, input.suggestions, move),
  };
}
