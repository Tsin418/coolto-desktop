import { computed, type Ref } from "vue";

import type { DesktopUser, PrivacyDeletionState, PrivacyGateState } from "@desktop/types";

export interface PrivacyGateHost {
  user: Ref<DesktopUser | undefined>;
  privacyState: Ref<PrivacyGateState | undefined>;
  deletionState: Ref<PrivacyDeletionState | undefined>;
  acceptPrivacy(): Promise<void>;
  declinePrivacy(): Promise<void>;
}

export function usePrivacyGate(host: PrivacyGateHost) {
  const open = computed(() => {
    const state = host.privacyState.value;
    // Startup failed before consent was read: the shell shows why. A consent form that the
    // host cannot accept would hide that reason.
    if (!state && !host.user.value) return false;
    if (host.deletionState.value?.status === "completed") return false;
    const serverAccepted = state?.available && state.consent?.status === "accepted";
    return !serverAccepted || Boolean(state?.restrictedRecovery);
  });
  const recoveryOpen = computed(() =>
    host.deletionState.value?.status !== undefined &&
    host.deletionState.value.status !== "idle" &&
    host.deletionState.value.status !== "completed",
  );
  return {
    accept: host.acceptPrivacy,
    decline: host.declinePrivacy,
    deletionState: host.deletionState,
    open,
    recoveryOpen,
    state: host.privacyState,
  };
}
