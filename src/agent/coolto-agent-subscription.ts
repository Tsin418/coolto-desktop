import type { Agent, AgentEvent } from "@earendil-works/pi-agent-core";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import type { CooltoAgentListener } from "./coolto-agent-types.js";
import { guardFailureEvent, mapPiEvent } from "./events.js";
import type { TurnGovernorStopReason } from "./turn-governor.js";

export interface CooltoRunEventState {
  /** A transient model failure the agent retries once; its run end stays internal. */
  transientRecoveryPending(): boolean;
  guardStopError(): string | undefined;
  stoppedForOutputRepetition(): boolean;
  turnGovernorStopReason(): TurnGovernorStopReason | undefined;
}

/** Maps pi events (plus approval events) to Coolto events for one listener. */
export function subscribeCooltoAgent(
  agent: Agent,
  approvals: ApprovalManager | undefined,
  state: CooltoRunEventState,
  listener: CooltoAgentListener,
): () => void {
  const unsubscribeAgent = agent.subscribe(
    async (event: AgentEvent, signal: AbortSignal) => {
      const mapped = mapPiEvent(event);
      if (!mapped) return;
      if (
        (mapped.type === "run.failed" || mapped.type === "run.completed") &&
        state.transientRecoveryPending()
      ) return;
      const guardError = mapped.type === "run.completed" ? state.guardStopError() : undefined;
      if (guardError) {
        if (state.stoppedForOutputRepetition()) return;
        await listener(guardFailureEvent(guardError, state.turnGovernorStopReason()), signal);
        return;
      }
      await listener(mapped, signal);
    },
  );
  const unsubscribeApprovals = approvals?.subscribe(
    async (event) => listener(event, new AbortController().signal),
  );
  return () => {
    unsubscribeAgent();
    unsubscribeApprovals?.();
  };
}
