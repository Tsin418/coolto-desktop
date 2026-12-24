import { shallowRef } from "vue";

import type { AgentTaskProposalView, DesktopApi } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";

/** The two steps of every task dialog: fill in, then read what it will do and start it. */
export function useTaskProposal(api: DesktopApi, started: (taskId: string) => void) {
  const stage = shallowRef<"configure" | "review">("configure");
  const proposal = shallowRef<AgentTaskProposalView>();
  const busy = shallowRef(false);
  const error = shallowRef<string>();

  async function attempt(work: () => Promise<void>): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = undefined;
    try { await work(); }
    catch (cause) { error.value = desktopErrorMessage(cause); }
    finally { busy.value = false; }
  }
  const prepare = (load: () => Promise<AgentTaskProposalView>): Promise<void> => attempt(async () => {
    proposal.value = await load();
    stage.value = "review";
  });
  const start = (): Promise<void> => attempt(async () => {
    if (!proposal.value) return;
    started((await api.agentTasks.executeProposal(proposal.value.id)).task.id);
  });
  function edit(): void { stage.value = "configure"; proposal.value = undefined; error.value = undefined; }
  function fail(message: string): void { error.value = message; }
  return { stage, proposal, busy, error, prepare, start, edit, fail };
}
