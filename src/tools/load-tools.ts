import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ToolCapabilityMetadataV1 } from "../agent-task/tool-capability-types.js";
import { TOOL_GROUPS, type ToolGroup } from "./tool-groups.js";

export interface ToolGroupLoad {
  loaded: ToolGroup[];
  /** Tools the next model call has, and this one did not. */
  addedToolNames: string[];
  /** Groups this chat cannot have now, with the reason in words for the user. */
  refused: Array<{ group: ToolGroup; reason: string }>;
}

export interface ToolGroupLoader {
  load(groups: readonly ToolGroup[]): ToolGroupLoad;
}

const parameters = Type.Object({
  groups: Type.Array(Type.Union(TOOL_GROUPS.map((group) => Type.Literal(group))), {
    minItems: 1, maxItems: TOOL_GROUPS.length,
    description: "要加载的能力组，含义见系统提示中的“按需加载的能力”。",
  }),
});

/** Lets the model ask for a group the host did not foresee. */
export function createLoadToolsTool(
  loader: ToolGroupLoader,
): AgentTool<typeof parameters> & { capability: ToolCapabilityMetadataV1 } {
  return {
    name: "load_tools",
    label: "准备所需能力",
    description: "用户的要求需要当前工具表里没有的能力时调用，一次可以加载几组。加载后继续完成用户的要求，不要停下来汇报。",
    parameters,
    // A background task has exactly the tools the user granted: nobody grants this scope.
    capability: {
      sideEffect: "read", risk: "R0", requiredScopes: ["tools.load"], concurrency: "parallel",
      idempotency: "none", evidence: "none", requiresFreshObservation: false, unattendedAllowed: false,
    },
    execute: async (_toolCallId, { groups }) => {
      const { loaded, addedToolNames, refused } = loader.load(groups as ToolGroup[]);
      const details = {
        loaded, refused,
        instruction: loaded.length
          ? "对应的工具和规则已经可用，直接继续用户的要求。"
          : "没有加载任何能力。请把原因如实告诉用户。",
      };
      return {
        content: [{ type: "text", text: JSON.stringify(details) }], details,
        ...(addedToolNames.length ? { addedToolNames } : {}),
      };
    },
  };
}
