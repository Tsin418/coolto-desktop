import assert from "node:assert/strict";
import test from "node:test";

import type { AgentTool } from "@earendil-works/pi-agent-core";

import {
  applyToolCapabilities,
  requireToolCapability,
  type CapabilityAgentTool,
} from "../src/tools/tool-capabilities.js";

const declaring = (): CapabilityAgentTool => ({
  name: "prepare_custom_change", label: "", description: "", parameters: {} as never,
  execute: async () => ({ content: [], details: {} }),
  capability: {
    sideEffect: "reversible", risk: "R1", requiredScopes: ["custom:local"],
    concurrency: "sequential", idempotency: "none", evidence: "none",
    requiresFreshObservation: false, unattendedAllowed: false,
  },
});

test("a tool keeps the capability it declares itself", () => {
  const declared = declaring();
  const [wrapped] = applyToolCapabilities([declared]);
  assert.deepEqual(requireToolCapability(wrapped!), declared.capability);
  assert.equal(wrapped!.executionMode, "sequential");
});

test("wrapping does not share the declared capability object", () => {
  const original = declaring();
  const [wrapped] = applyToolCapabilities([original]);
  wrapped!.capability.requiredScopes.push("mutated");
  assert.deepEqual(original.capability.requiredScopes, ["custom:local"]);
});

test("tools without a declared capability still use the host fallback", () => {
  const plain = (name: string, executionMode?: "sequential"): AgentTool => ({
    name, label: name, description: "", parameters: {} as never,
    ...(executionMode ? { executionMode } : {}),
    execute: async () => ({ content: [], details: {} }),
  });
  const [read, write] = applyToolCapabilities([
    plain("custom_reader"), plain("custom_writer", "sequential"),
  ]);
  assert.equal(read!.capability.sideEffect, "read");
  assert.deepEqual(read!.capability.requiredScopes, ["app.tool.custom_reader"]);
  assert.equal(write!.capability.sideEffect, "reversible");
  assert.equal(write!.capability.unattendedAllowed, false);
});
