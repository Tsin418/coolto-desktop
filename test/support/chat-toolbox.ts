import type { AgentMessage, AgentTool } from "@earendil-works/pi-agent-core";

import type { TurnSignals } from "../../src/agent/tool-group-intent.js";
import { ConversationToolbox } from "../../src/desktop/main/agent-task/conversation-toolbox.js";
import { textTokens } from "../../src/desktop/main/context-compaction-tail.js";
import { fullToolRegistry } from "./full-tool-registry.js";

/** A chat with all tools of the app and a transcript, but without a model. */
export function chatWithAllTools(options: { window?: number; page?: string } = {}) {
  const state = {
    page: options.page, window: options.window ?? 128_000, workspace: false,
    task: undefined as { id: string; capabilityProfile: string } | undefined, allowedActions: [] as string[],
    messages: [] as AgentMessage[], allowed: [] as AgentTool[],
  };
  const toolbox: ConversationToolbox = new ConversationToolbox({
    conversationId: "chat",
    harness: {
      tasks: { findRunningByConversation: async () => state.task ?? null },
      grants: { getActive: async () => ({ grant: { allowedActions: state.allowedActions }, revocation: null }) },
    } as never,
    activeUrl: () => state.page,
    hasWorkspace: () => state.workspace,
    contextWindow: () => state.window,
    agent: () => ({
      getMessages: () => state.messages,
      setTools: (tools: AgentTool[]) => { state.allowed = tools; },
    }) as never,
  }, () => tools);
  const tools = fullToolRegistry({ toolGroups: toolbox });
  const request = () => toolbox.describe(state.allowed, state.messages);
  return {
    state, tools, toolbox, request,
    async send(text: string, signals?: TurnSignals) {
      state.messages.push({ role: "user", content: text, timestamp: state.messages.length });
      const said = state.messages.pop()!;
      await toolbox.scope(text, signals);
      state.messages.push(said);
      return request();
    },
    /** The model called a tool. */
    called(name: string, args: Record<string, unknown> = {}) {
      state.messages.push({
        role: "assistant", content: [{ type: "toolCall", id: `call-${state.messages.length}`, name, arguments: args }],
      } as unknown as AgentMessage);
      return request();
    },
    names: () => request().tools.map(({ name }) => name),
    tokens() {
      const { systemPrompt, tools: described } = request();
      return textTokens(systemPrompt + JSON.stringify(described.map(
        ({ name, description, parameters }) => ({ name, description, parameters }))));
    },
  };
}
