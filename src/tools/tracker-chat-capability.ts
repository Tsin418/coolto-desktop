import type { ToolCapabilityMetadataV1 } from "../agent-task/tool-capability-types.js";

/** No background task can be granted `scope`: these tools serve what the user says in a chat. */
export function chatTrackerCapability(scope: string, sideEffect: "read" | "reversible"): ToolCapabilityMetadataV1 {
  return {
    sideEffect, risk: sideEffect === "read" ? "R0" : "R1", requiredScopes: [scope],
    concurrency: "sequential", idempotency: sideEffect === "read" ? "none" : "request_key",
    evidence: "none", requiresFreshObservation: false, unattendedAllowed: false,
  };
}

export function toolResult<T>(details: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
}
