import type { DesktopApi, OnboardingStatus } from "@desktop/types";
import { setDesktopApiOverride } from "../lib/desktop-api";
import { loadProfileName } from "../profile/profile-name";
import { createOnboardingSampleRuntime, type OnboardingSampleRuntime } from "./onboarding-sample-api";

/** Puts the samples of the tour in place of the user's data on screen, the name in the sidebar included. */
export function createSampleWorkspace(base: DesktopApi) {
  let runtime: OnboardingSampleRuntime | undefined;
  return {
    start(step: OnboardingStatus["step"]): void {
      runtime = createOnboardingSampleRuntime(base, step);
      setDesktopApiOverride(runtime.api);
      void loadProfileName(runtime.api);
    },
    setStep(step: OnboardingStatus["step"]): void { runtime?.setStep(step); },
    /** Resolves once the user's own name is back. */
    end(): Promise<void> {
      runtime = undefined;
      setDesktopApiOverride(undefined);
      return loadProfileName(base);
    },
  };
}
