import { ref } from "vue";

import { desktopApi } from "../lib/desktop-api";
import type { StartupProblem } from "./startup-problem-text";

/** After this, a start that has not finished says so. */
const SLOW_START_MS = 20_000;

/** Opens the saved data at start, or says why it does not open. */
export function useWorkspaceStart(onOpened: () => Promise<void>, onClosed: () => void) {
  const booting = ref(true);
  const workspaceOpen = ref(false);
  /** Set while the saved data is not open; the page then offers ways out instead of empty lists. */
  const startupProblem = ref<StartupProblem>();

  async function restore(): Promise<void> {
    booting.value = true;
    const slow = setTimeout(() => { startupProblem.value ??= "slow"; }, SLOW_START_MS);
    try {
      startupProblem.value = await enterWorkspace();
    } finally {
      clearTimeout(slow);
      if (startupProblem.value) {
        workspaceOpen.value = false;
        onClosed();
      }
      booting.value = false;
    }
  }

  async function enterWorkspace(): Promise<StartupProblem | undefined> {
    const { problem } = await desktopApi.data.recovery.check().catch(() => ({ problem: "unknown" as const }));
    if (problem) return problem;
    workspaceOpen.value = true;
    // Empty lists would look as if everything was gone.
    return onOpened().then(() => undefined, () => "unknown" as const);
  }

  return { booting, restore, startupProblem, workspaceOpen };
}
