import type { AgentTool } from "@earendil-works/pi-agent-core";

import { createToolRegistry, type ToolRegistryDependencies } from "../../src/tools/registry.js";

/** Answers to every property and call, so that a tool can be built without its service. */
const anything: unknown = new Proxy(function stub() {}, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "stub" : key === "then" ? undefined : anything,
  apply: () => anything,
});

/** Every tool the app can offer, for tests that look at names and definitions only. */
export function fullToolRegistry(own: Partial<ToolRegistryDependencies> = {}): AgentTool[] {
  const dependencies = new Proxy({ conversationId: "chat", preferenceOwnerId: "owner", ...own } as object, {
    get: (target, key) => key in target ? Reflect.get(target, key) as unknown : anything,
  });
  return createToolRegistry(dependencies as ToolRegistryDependencies);
}
