// One chat with two tools through the app's own agent, against a replayed service.
import assert from "node:assert/strict";

import { createCooltoAgent } from "../../src/agent/create-agent.js";
import type { CooltoAgentEvent } from "../../src/agent/events.js";
import { createOpenAiCompatibleDependencies } from "../../src/agent/openai-compatible-runtime.js";
import { desktopErrorMessage } from "../../src/desktop/renderer/src/chat/desktop-error-message.js";
import type { MockAnswer, ProviderMock } from "./provider-mock-server.js";

interface WireMessage {
  role: string;
  content?: unknown;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
}

export interface Chat {
  ask(text: string, ...answers: MockAnswer[]): Promise<Outcome>;
  executed: Array<{ name: string; args: unknown }>;
}
export interface Outcome {
  /** What appeared on screen while the answers were written, and the saved last answer. */
  live: string;
  answer: string;
  /** Empty when the run ended well. */
  error: string;
}

export const LOOKUP = "lookup";
export const SAVE = "save_note";

export function replayChat(mock: ProviderMock, options: { address?: string; model?: string; key?: string;
  /** The same call gets the same answer every time, as with real tools when nothing changed. */
  still?: boolean } = {}): Chat {
  const address = options.address ?? mock.baseUrl;
  const executed: Chat["executed"] = [];
  const tool = (name: string, properties: object, required: string[]) => ({
    name, label: name, description: name, parameters: { type: "object", properties, required },
    execute: async (_id: string, args: unknown) => {
      executed.push({ name, args });
      return { content: [{ type: "text", text: `result ${options.still ? JSON.stringify(args) : executed.length}` }], details: undefined };
    },
  });
  const agent = createCooltoAgent({ systemPrompt: "SYSTEM", tools: [
    tool(LOOKUP, { query: { type: "string" } }, ["query"]),
    tool(SAVE, { text: { type: "string" } }, []),
  ] as never }, createOpenAiCompatibleDependencies(options.model ?? "some-model", address, () => options.key ?? "test-key"));
  let live = "";
  agent.subscribe((event: CooltoAgentEvent) => { if (event.type === "message.delta") live += event.text; });
  return {
    executed,
    ask: async (text, ...answers) => {
      live = "";
      mock.answer(...answers);
      const run = () => agent.prompt(text);
      await (address === mock.baseUrl ? run() : mock.at(address, run));
      const last = agent.getMessages().at(-1);
      const answer = last?.role === "assistant"
        ? last.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("") : "";
      return { live, answer, error: agent.runStopError ? desktopErrorMessage(agent.runStopError) : "" };
    },
  };
}

/** A strict service refuses a history whose results do not match its calls one to one. */
export function assertSoundHistory(mock: ProviderMock): void {
  for (const { body } of mock.requests) {
    let open: string[] = [];
    const seen = new Set<string>();
    for (const message of body.messages as WireMessage[]) {
      if (message.role === "tool") {
        assert.ok(open.includes(message.tool_call_id ?? ""), `a result without its call: ${message.tool_call_id}`);
        open = open.filter((id) => id !== message.tool_call_id);
        continue;
      }
      assert.equal(open.length, 0, "a call without its result");
      for (const call of message.tool_calls ?? []) {
        assert.ok(call.id && !seen.has(call.id), `an id that is empty or used twice: "${call.id}"`);
        assert.ok(call.function.name, "a call without a name");
        assert.equal(typeof JSON.parse(call.function.arguments), "object");
        seen.add(call.id);
        open.push(call.id);
      }
    }
  }
}
