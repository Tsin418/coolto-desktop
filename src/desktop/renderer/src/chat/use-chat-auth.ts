import { onBeforeUnmount, ref } from "vue";

import type {
  DesktopUser,
  PrivacyDeletionState,
  PrivacyGateState,
} from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { desktopErrorMessage } from "./desktop-error-message";
import { translate } from "../i18n/locale";
import type { StartupProblem } from "../app/startup-problem-text";

/** After this, a start that has not finished says so. */
const SLOW_START_MS = 20_000;

export function useChatAuth(
  onAuthenticated: () => Promise<void>,
  onLogout: () => void,
  cancelRunning: () => Promise<void>,
) {
  const booting = ref(true);
  const user = ref<DesktopUser>();
  const privacyState = ref<PrivacyGateState>();
  const deletionState = ref<PrivacyDeletionState>();
  const loginBusy = ref(false);
  const loginError = ref<string>();
  /** Set while the saved data is not open; the page then offers ways out instead of empty lists. */
  const startupProblem = ref<StartupProblem>();
  const unsubscribeDeletion = desktopApi.privacy.onDeletionStateChange((state) => {
    deletionState.value = state;
    if (state.status !== "idle" && state.status !== "awaiting_control_ack" && user.value) {
      user.value = undefined;
      privacyState.value = undefined;
      onLogout();
    }
  });
  const unsubscribePrivacy = desktopApi.privacy.onStateChange((state) => {
    privacyState.value = state;
    if (state.restrictedRecovery) void refreshDeletion().catch(() => undefined);
  });
  onBeforeUnmount(() => {
    unsubscribeDeletion();
    unsubscribePrivacy();
  });

  async function refreshPrivacy(): Promise<void> {
    privacyState.value = await desktopApi.privacy.getState();
  }

  async function refreshDeletion(): Promise<void> {
    deletionState.value = await desktopApi.privacy.getDeletionState();
  }

  function privacyAccepted(): boolean {
    const state = privacyState.value;
    return Boolean(!state?.restrictedRecovery &&
      state?.available && state.consent?.status === "accepted");
  }

  function deletionActive(): boolean {
    return Boolean(deletionState.value && deletionState.value.status !== "idle");
  }

  async function restore(): Promise<void> {
    booting.value = true;
    const slow = setTimeout(() => { startupProblem.value ??= "slow"; }, SLOW_START_MS);
    try {
      user.value = await desktopApi.auth.getCurrentUser();
      await refreshPrivacy();
      await refreshDeletion();
      startupProblem.value = await enterWorkspace();
    } catch {
      startupProblem.value = await workspaceProblem() ?? "unknown";
    } finally {
      clearTimeout(slow);
      if (startupProblem.value) leaveWorkspace();
      booting.value = false;
    }
  }

  /** Opens the workspace once consent allows it; returns why it did not open. */
  async function enterWorkspace(): Promise<StartupProblem | undefined> {
    if (!user.value || deletionActive() || !privacyAccepted()) return undefined;
    const problem = await workspaceProblem();
    if (problem) return problem;
    // Empty lists would look as if everything was gone.
    return onAuthenticated().then(() => undefined, () => "unknown" as const);
  }

  async function workspaceProblem(): Promise<StartupProblem | undefined> {
    const { problem } = await desktopApi.data.recovery.check().catch(() => ({ problem: "unknown" as const }));
    return problem ?? undefined;
  }

  function leaveWorkspace(): void {
    user.value = undefined;
    onLogout();
  }

  async function acceptPrivacy(): Promise<void> {
    loginBusy.value = true;
    loginError.value = undefined;
    try {
      privacyState.value = await desktopApi.privacy.accept();
      startupProblem.value = await enterWorkspace();
    } catch (error: unknown) {
      // Accepting also opens the data for the first time.
      loginError.value = translate(desktopErrorMessage(error));
      startupProblem.value = await workspaceProblem();
    } finally {
      if (startupProblem.value) leaveWorkspace();
      loginBusy.value = false;
    }
  }

  async function declinePrivacy(): Promise<void> {
    loginBusy.value = true;
    loginError.value = undefined;
    try {
      privacyState.value = await desktopApi.privacy.decline();
    } catch (error: unknown) {
      loginError.value = translate(desktopErrorMessage(error));
    } finally {
      loginBusy.value = false;
    }
  }

  async function logout(): Promise<void> {
    await cancelRunning();
    await desktopApi.auth.logout();
    user.value = undefined;
    privacyState.value = undefined;
    deletionState.value = undefined;
    onLogout();
    await refreshPrivacy().catch(() => undefined);
  }

  return {
    acceptPrivacy,
    booting,
    declinePrivacy,
    deletionState,
    loginBusy,
    loginError,
    logout,
    privacyState,
    refreshDeletion,
    refreshPrivacy,
    restore,
    startupProblem,
    user,
  };
}
